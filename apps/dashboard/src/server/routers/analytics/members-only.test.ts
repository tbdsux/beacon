import { call } from "@orpc/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { shareAccessCookie } from "../../auth/share";
import { overview } from "./overview";
import { pageJourney } from "./page-journey";
import { topPaths } from "./top-paths";

const site = {
  id: "11111111-1111-4111-8111-111111111111",
  ownerId: "u1",
  timezone: "UTC",
  publicShareId: "share-abc",
  publicSharePasswordHash: null,
  isActive: true,
  members: [],
};
const session = vi.fn();

vi.mock("../../services", () => ({
  getServices: () => ({
    db: {
      query: {
        websites: { findFirst: () => Promise.resolve(site) },
      },
    },
    redis: { eval: () => Promise.resolve(1) },
    clickhouse: {
      query: () =>
        Promise.resolve({
          json: () => Promise.resolve([{}]),
        }),
    },
  }),
}));
vi.mock("../../auth/session", () => ({
  resolveSession: () => session() as unknown,
  toSafeUser: (user: unknown) => user,
}));

const range = {
  websiteId: site.id,
  from: "2026-06-01T00:00:00Z",
  to: "2026-06-02T00:00:00Z",
};
const options = () => ({
  context: {
    request: new Request("http://localhost", {
      headers: {
        cookie: shareAccessCookie(
          site as unknown as Parameters<typeof shareAccessCookie>[0],
        ).split(";")[0]!,
      },
    }),
    resHeaders: new Headers(),
  },
});

describe("journeys", () => {
  beforeEach(() => {
    session.mockResolvedValue({ user: { id: "u1", role: "viewer" } });
  });

  it("refuse a share link that opens the overview", async () => {
    session.mockResolvedValue(null);

    await expect(call(overview, range, options())).resolves.toBeDefined();
    await expect(
      call(pageJourney, { ...range, page: "/" }, options()),
    ).rejects.toMatchObject({ code: "UNAUTHORIZED" });
    await expect(call(topPaths, range, options())).rejects.toMatchObject({
      code: "UNAUTHORIZED",
    });
  });
});
