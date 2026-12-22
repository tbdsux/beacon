import { call } from "@orpc/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { metrics } from "./metrics";
import { overview } from "./overview";
import { timeseries } from "./timeseries";

const websiteId = "11111111-1111-4111-8111-111111111111";
const access = vi.hoisted(() => ({ shared: false }));
const days = vi.hoisted(() => ({
  from: "2026-01-01" as string | null,
  to: "2026-06-30" as string | null,
}));
const queries: { query: string; query_params: Record<string, unknown> }[] = [];

vi.mock("../../auth/website-access", () => ({
  requireAnalyticsAccess: () =>
    Promise.resolve({
      website: { timezone: "UTC" },
      canManage: false,
      shared: access.shared,
    }),
}));
vi.mock("../../auth/session", () => ({
  resolveSession: () => Promise.resolve(null),
}));
vi.mock("../../services", () => ({
  getServices: () => ({
    db: {
      query: {
        goals: {
          findFirst: () => Promise.resolve({ type: "event", value: "signup" }),
        },
      },
      select: () => ({
        from: () => ({
          where: () => ({
            orderBy: () =>
              Promise.resolve([
                {
                  importId: "import",
                  source: "ga4",
                  ...days,
                },
              ]),
          }),
        }),
      }),
    },
    clickhouse: {
      query: (args: (typeof queries)[number]) => {
        queries.push(args);

        // Beacon's own data starts on 5 June; every other query finds nothing.
        const rows = args.query.includes("first_hour")
          ? [{ events: 3, day: "2026-06-05" }]
          : [];

        return Promise.resolve({ json: () => Promise.resolve(rows) });
      },
    },
  }),
}));

const input = {
  websiteId,
  from: "2026-06-01T00:00:00.000Z",
  to: "2026-06-11T00:00:00.000Z",
  imported: true,
};
const context = {
  context: {
    request: new Request("http://localhost"),
    resHeaders: new Headers(),
  },
};
const importedQueries = () =>
  queries.filter((q) => q.query.includes("imported_stats"));

describe("imported history", () => {
  beforeEach(() => {
    queries.length = 0;
    access.shared = false;
  });

  it("ends the day before Beacon's own first event", async () => {
    const { imported } = await call(overview, input, context);

    expect(imported).toEqual({
      included: true,
      filtered: false,
      sources: ["ga4"],
      days: { from: "2026-06-01", to: "2026-06-04" },
    });
    // This period and the one before it.
    expect(importedQueries().map((q) => q.query_params)).toEqual([
      expect.objectContaining({ from0: "2026-06-01", to0: "2026-06-04" }),
      expect.objectContaining({ from0: "2026-05-22", to0: "2026-05-31" }),
    ]);
  });

  it("is reported but not read while it is switched off or a filter is on", async () => {
    const off = await call(overview, { ...input, imported: false }, context);
    const filtered = await call(
      overview,
      { ...input, filters: { country: { op: "is", values: ["US"] } } },
      context,
    );

    expect(off.imported).toMatchObject({ included: false, filtered: false });
    expect(filtered.imported).toMatchObject({
      included: false,
      filtered: true,
    });
    expect(importedQueries()).toEqual([]);
  });

  it("stays out of share links, whatever they ask for", async () => {
    access.shared = true;

    expect((await call(overview, input, context)).imported).toBeNull();
    await call(timeseries, input, context);
    expect(importedQueries()).toEqual([]);
  });

  it("stays out of breakdowns that show a goal's conversions", async () => {
    const pages = { ...input, type: "pages" as const };

    await call(metrics, pages, context);
    expect(importedQueries()).toHaveLength(1);

    queries.length = 0;
    await call(metrics, { ...pages, goalId: websiteId }, context);
    expect(importedQueries()).toEqual([]);
    expect(queries[0]?.query).toContain("AS conversions");
  });

  it("says nothing of an import whose days retention has deleted", async () => {
    Object.assign(days, { from: null, to: null });

    expect((await call(overview, input, context)).imported).toBeNull();
    expect(importedQueries()).toEqual([]);

    Object.assign(days, { from: "2026-01-01", to: "2026-06-30" });
  });

  it("shows a short range by day when it has imported days", async () => {
    const twoDays = { ...input, to: "2026-06-03T00:00:00.000Z" };

    expect((await call(timeseries, twoDays, context)).granularity).toBe("day");
    expect(
      (await call(timeseries, { ...twoDays, imported: false }, context))
        .granularity,
    ).toBe("hour");
  });
});
