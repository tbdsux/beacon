import type { ClickHouseClient } from "@clickhouse/client";
import { describe, expect, it } from "vitest";
import {
  getImportedTotals,
  mergeMetric,
  mergeOverview,
  mergeTimeseries,
  pickSpans,
  wholeDays,
} from "./imported";
import { getSearchRows } from "./search";

const [newer, older] = ["newer", "older"];

describe("pickSpans", () => {
  it("reads every day from one import only, the newest first", () => {
    expect(
      pickSpans(
        [
          { importId: newer, from: "2026-01-10", to: "2026-01-20" },
          { importId: older, from: "2026-01-01", to: "2026-01-31" },
        ],
        { from: "2026-01-05", to: "2026-01-25" },
      ),
    ).toEqual([
      { importId: newer, from: "2026-01-10", to: "2026-01-20" },
      { importId: older, from: "2026-01-05", to: "2026-01-09" },
      { importId: older, from: "2026-01-21", to: "2026-01-25" },
    ]);
  });

  it("finds nothing outside the range or in an empty one", () => {
    const imports = [{ importId: newer, from: "2026-01-01", to: "2026-01-31" }];

    expect(
      pickSpans(imports, { from: "2026-02-01", to: "2026-02-05" }),
    ).toEqual([]);
    expect(
      pickSpans(imports, { from: "2026-01-05", to: "2026-01-04" }),
    ).toEqual([]);
  });
});

describe("wholeDays", () => {
  it("counts only days that lie completely inside, in the site's timezone", () => {
    // Midnight to midnight in Berlin, over the change to winter time.
    expect(
      wholeDays(
        new Date("2026-10-23T22:00:00Z"),
        new Date("2026-10-26T23:00:00Z"),
        "Europe/Berlin",
      ),
    ).toEqual({ from: "2026-10-24", to: "2026-10-26" });

    // 24 hours from noon hold no whole day.
    const { from, to } = wholeDays(
      new Date("2026-06-01T12:00:00Z"),
      new Date("2026-06-02T12:00:00Z"),
      "UTC",
    );

    expect(from > to).toBe(true);
  });
});

describe("merging", () => {
  it("adds totals and weighs rates by visits", () => {
    const own = {
      pageviews: 30,
      visitors: 10,
      visits: 10,
      bounceRate: 0.5,
      avgDuration: 60,
    };

    expect(
      mergeOverview(own, {
        pageviews: 70,
        visitors: 20,
        visits: 30,
        bounces: 3,
        duration: 600,
      }),
    ).toEqual({
      pageviews: 100,
      visitors: 30,
      visits: 40,
      bounceRate: 0.2,
      avgDuration: 30,
    });
  });

  it("fills only the buckets Beacon has", () => {
    const point = (t: string, visitors: number) => ({
      t,
      visitors,
      pageviews: visitors,
    });

    expect(
      mergeTimeseries(
        [point("2026-01-01T00:00:00", 0), point("2026-01-02T00:00:00", 4)],
        [point("2026-01-01T00:00:00", 3), point("2025-12-31T00:00:00", 9)],
      ),
    ).toEqual([
      point("2026-01-01T00:00:00", 3),
      point("2026-01-02T00:00:00", 4),
    ]);
  });

  it("keeps a point empty that has not started yet", () => {
    const t = "2026-01-02T00:00:00";
    const later = { t, pageviews: null, visitors: null };

    expect(
      mergeTimeseries([later], [{ t, pageviews: 3, visitors: 2 }]),
    ).toEqual([later]);
  });

  it("joins breakdown rows by value and ranks entry pages by visits", () => {
    const own = [
      { value: "/a", visitors: 5, count: 5 },
      { value: "/b", visitors: 4, count: 9 },
    ];
    const imported = [
      { value: "/b", visitors: 3, count: 1 },
      { value: "/c", visitors: 6, count: 20 },
    ];

    expect(mergeMetric(own, imported, "pages", 2)).toEqual([
      { value: "/b", visitors: 7, count: 10 },
      { value: "/c", visitors: 6, count: 20 },
    ]);
    expect(mergeMetric(own, imported, "entry", 3).map((r) => r.value)).toEqual([
      "/c",
      "/b",
      "/a",
    ]);
  });
});

describe("queries", () => {
  const recorder = () => {
    const calls: { query: string; query_params: Record<string, unknown> }[] =
      [];
    const ch = {
      query: (args: (typeof calls)[number]) => {
        calls.push(args);

        return Promise.resolve({ json: () => Promise.resolve([]) });
      },
    } as unknown as ClickHouseClient;

    return { ch, calls };
  };

  it("reads nothing when no span applies", async () => {
    const { ch, calls } = recorder();

    await getImportedTotals(ch, { websiteId: "w", spans: [] });

    expect(calls[0]?.query).toContain("AND (0)");
  });

  it("lists the pages of a query from the paired rows, weighing positions", async () => {
    const { ch, calls } = recorder();

    await getSearchRows(ch, {
      websiteId: "w",
      linkId: "l",
      from: "2026-01-01",
      to: "2026-01-31",
      by: "page",
      within: "beacon",
      limit: 10,
    });

    expect(calls[0]?.query).toContain("AND query = {within:String}");
    expect(calls[0]?.query).toContain(
      "sum(t.position * t.impressions) / impressions",
    );
    expect(calls[0]?.query_params).toMatchObject({
      report: "pair",
      within: "beacon",
    });
  });
});
