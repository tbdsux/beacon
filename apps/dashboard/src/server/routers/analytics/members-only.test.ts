import { call } from "@orpc/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { shareAccessCookie } from "../../auth/share";
import { journeyPages } from "./journey-pages";
import { overview } from "./overview";
import { pageJourney } from "./page-journey";
import { retention } from "./retention";
import { topPaths } from "./top-paths";

const DAY_MS = 86_400_000;
const site = {
  id: "11111111-1111-4111-8111-111111111111",
  ownerId: "u1",
  timezone: "UTC",
  publicShareId: "share-abc",
  publicSharePasswordHash: null,
  isActive: true,
  members: [],
  createdAt: new Date(Date.now() - 100 * DAY_MS),
};
const session = vi.fn();
const settings = vi.fn();

vi.mock("../../services", () => ({
  getServices: () => ({
    db: {
      query: {
        websites: { findFirst: () => Promise.resolve(site) },
        systemSettings: { findFirst: settings },
      },
    },
    redis: { eval: () => Promise.resolve(1) },
    clickhouse: {
      query: () =>
        Promise.resolve({
          json: () =>
            Promise.resolve([
              {
                first: "2026-06-01",
                last: "2026-06-01",
                current: "2026-06-01",
              },
            ]),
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

describe("journeys and retention", () => {
  beforeEach(() => {
    session.mockResolvedValue({ user: { id: "u1", role: "viewer" } });
    settings.mockResolvedValue({ dataRetentionDays: 0 });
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
    await expect(call(journeyPages, range, options())).rejects.toMatchObject({
      code: "UNAUTHORIZED",
    });
    await expect(
      call(retention, { ...range, period: "week" }, options()),
    ).rejects.toMatchObject({ code: "UNAUTHORIZED" });
  });

  it("report deleted events only when the site is older than what is kept", async () => {
    const deletedBefore = async (days: number) => {
      settings.mockResolvedValue({ dataRetentionDays: days });

      return (await call(retention, { ...range, period: "week" }, options()))
        .deletedBefore;
    };

    expect(await deletedBefore(0)).toBeNull();
    expect(await deletedBefore(365)).toBeNull();
    expect(Date.parse((await deletedBefore(90)) ?? "")).toBeCloseTo(
      Date.now() - 90 * DAY_MS,
      -4,
    );
  });
});
