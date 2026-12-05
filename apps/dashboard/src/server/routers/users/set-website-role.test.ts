import { apiKeys, websiteMembers } from "@beacon/db-postgres";
import { call } from "@orpc/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SafeUser } from "../../auth/session";
import { setWebsiteRole } from "./set-website-role";

const WEBSITE_ID = "4f0c2b9e-8a3d-4c1e-9b7a-2d5e6f708192";
const USER_ID = "5a1d3c0f-9b4e-4d2f-8c8b-3e6f70819203";
const me: SafeUser = {
  id: "me",
  email: "me@test.dev",
  name: "Me",
  role: "superadmin",
  totpEnabled: false,
};
let targetRole: SafeUser["role"];
const deleted: unknown[] = [];
const tx = {
  delete: (table: unknown) => ({
    where: () => {
      deleted.push(table);

      return Promise.resolve();
    },
  }),
  insert: () => ({ values: () => ({ onConflictDoUpdate: async () => {} }) }),
};

vi.mock("../../services", () => ({
  getServices: () => ({
    db: {
      query: {
        websites: {
          findFirst: () =>
            Promise.resolve({ id: WEBSITE_ID, ownerId: "owner", members: [] }),
        },
        users: { findFirst: () => Promise.resolve({ role: targetRole }) },
      },
      transaction: (fn: (t: typeof tx) => Promise<void>) => fn(tx),
    },
  }),
}));
vi.mock("../../auth/session", () => ({
  resolveSession: () => Promise.resolve({ user: me, sessionId: "s1" }),
  toSafeUser: (user: SafeUser) => user,
}));

const run = (role: "admin" | "viewer" | null) =>
  call(
    setWebsiteRole,
    { userId: USER_ID, websiteId: WEBSITE_ID, role },
    {
      context: {
        request: new Request("http://localhost"),
        resHeaders: new Headers(),
      },
    },
  );

describe("setWebsiteRole", () => {
  beforeEach(() => {
    deleted.length = 0;
    targetRole = "viewer";
  });

  it("drops the user's site keys on removal and downgrade, not on admin", async () => {
    await run(null);
    expect(deleted).toEqual([websiteMembers, apiKeys]);

    deleted.length = 0;
    await run("viewer");
    expect(deleted).toEqual([apiKeys]);

    deleted.length = 0;
    await run("admin");
    expect(deleted).toEqual([]);
  });

  it("leaves a superadmin's keys alone", async () => {
    targetRole = "superadmin";

    await run(null);
    expect(deleted).toEqual([websiteMembers]);
  });
});
