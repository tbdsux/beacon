import { call } from "@orpc/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { SHARE_TOKEN_HEADER } from "@/lib/schemas/sharing";
import { shareAccessToken } from "../../auth/share";
import { remove } from "./delete";
import { list } from "./list";
import { upsert } from "./upsert";

const WEBSITE_ID = "4f0c2b9e-8a3d-4c1e-9b7a-2d5e6f708192";
const SEGMENT_ID = "5a1d3c0f-9b4e-4d2f-8c8b-3e6f70819203";
const website = {
  id: WEBSITE_ID,
  ownerId: "owner",
  publicShareId: "share-abc",
  publicSharePasswordHash: null,
  isActive: true,
};
const filters = { country: { op: "is" as const, values: ["US"] } };

let member: "admin" | "viewer" | undefined;
let signedIn: boolean;
let updated: unknown[];
const writes: string[] = [];

vi.mock("../../services", () => ({
  getServices: () => ({
    db: {
      query: {
        websites: {
          findFirst: () =>
            Promise.resolve({
              ...website,
              members: member ? [{ role: member }] : [],
            }),
        },
      },
      select: () => ({
        from: () => ({
          where: () => ({ orderBy: () => Promise.resolve([{ name: "US" }]) }),
        }),
      }),
      insert: () => ({
        values: (row: object) => ({
          returning: () => {
            writes.push("insert");

            return Promise.resolve([row]);
          },
        }),
      }),
      update: () => ({
        set: () => ({
          where: () => ({
            returning: () => {
              writes.push("update");

              return Promise.resolve(updated);
            },
          }),
        }),
      }),
      delete: () => ({
        where: () => {
          writes.push("delete");

          return Promise.resolve();
        },
      }),
    },
  }),
}));
vi.mock("../../auth/session", () => ({
  resolveSession: () =>
    Promise.resolve(
      signedIn ? { user: { id: "me", role: "viewer" }, sessionId: "s1" } : null,
    ),
  toSafeUser: (user: unknown) => user,
}));

/** Every request also holds a valid share link for the site: that must never be enough. */
const options = () => ({
  context: {
    request: new Request("http://localhost", {
      headers: { [SHARE_TOKEN_HEADER]: shareAccessToken(website as never) },
    }),
    resHeaders: new Headers(),
  },
});
const segment = { websiteId: WEBSITE_ID, name: "US", filters };
const actions = {
  list: () => call(list, { websiteId: WEBSITE_ID }, options()),
  create: () => call(upsert, segment, options()),
  update: () => call(upsert, { ...segment, id: SEGMENT_ID }, options()),
  delete: () =>
    call(remove, { websiteId: WEBSITE_ID, id: SEGMENT_ID }, options()),
};

describe("segments", () => {
  beforeEach(() => {
    signedIn = true;
    member = undefined;
    updated = [{ id: SEGMENT_ID }];
    writes.length = 0;
  });

  it("lets a viewer list but not change them", async () => {
    member = "viewer";

    await expect(actions.list()).resolves.toEqual([{ name: "US" }]);
    await expect(actions.create()).rejects.toThrow(/not found/i);
    await expect(actions.update()).rejects.toThrow(/not found/i);
    await expect(actions.delete()).rejects.toThrow(/not found/i);
    expect(writes).toEqual([]);
  });

  it("lets a site admin change them", async () => {
    member = "admin";

    await actions.create();
    await actions.update();
    await actions.delete();
    expect(writes).toEqual(["insert", "update", "delete"]);
  });

  it("shows nothing to someone holding only the share link", async () => {
    await expect(actions.list()).rejects.toThrow(/not found/i);

    signedIn = false;
    await expect(actions.list()).rejects.toThrow(/unauthorized/i);
  });

  it("reports an update of a segment that is gone or on another site", async () => {
    member = "admin";
    updated = [];

    await expect(actions.update()).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("refuses a segment without filters", async () => {
    member = "admin";

    await expect(
      call(upsert, { ...segment, filters: {} }, options()),
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
    expect(writes).toEqual([]);
  });
});
