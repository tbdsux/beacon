import type { ClickHouseClient } from "@clickhouse/client";
import { describe, expect, it } from "vitest";
import { getEventRevenue, getRevenue, getRevenueBreakdown } from "./revenue";

/** Records each query instead of running it. */
function fakeClickhouse() {
  const calls: { query: string; query_params: Record<string, unknown> }[] = [];
  const ch = {
    query: (args: (typeof calls)[number]) => {
      calls.push(args);

      return Promise.resolve({ json: () => Promise.resolve([]) });
    },
  } as unknown as ClickHouseClient;

  return { ch, calls };
}

const range = {
  websiteId: "00000000-0000-4000-8000-000000000001",
  from: new Date("2026-06-01T10:00:00Z"),
  to: new Date("2026-06-01T12:00:00Z"),
};
const filters = { country: { op: "is" as const, values: ["US"] } };

describe("getRevenue", () => {
  it("sums decimals per currency, from custom events with a usable amount", async () => {
    const { ch, calls } = fakeClickhouse();

    await getRevenue(ch, range);

    const query = calls[0]?.query ?? "";

    expect(query).toContain("sum(toDecimal128OrZero(");
    expect(query).toContain("GROUP BY currency");
    expect(query).toContain("event_type = 2");
    // The pattern that decides what counts as an amount, run here as ClickHouse would.
    const amount = new RegExp(/'(\^-\?.*?\$)'/.exec(query)?.[1] ?? "");

    for (const ok of ["49.9", "0", "-12.50", "1999"]) {
      expect(amount.test(ok), ok).toBe(true);
    }

    for (const bad of ["", "free", "1.2.3", "1,50", "$5", "1e9", "NaN", "."]) {
      expect(amount.test(bad), bad).toBe(false);
    }
  });

  it("picks whole visits by filter", async () => {
    const { ch, calls } = fakeClickhouse();

    await getRevenue(ch, { ...range, filters });

    expect(calls[0]?.query).toMatch(
      /visit_id IN \(SELECT visit_id FROM analytics\.events WHERE .*country/s,
    );
  });
});

describe("getEventRevenue", () => {
  it("asks nothing without event goals and picks visitors by filter", async () => {
    const { ch, calls } = fakeClickhouse();

    expect(await getEventRevenue(ch, { ...range, eventNames: [] })).toEqual([]);
    expect(calls).toHaveLength(0);

    await getEventRevenue(ch, { ...range, filters, eventNames: ["purchase"] });
    expect(calls[0]?.query).toContain("visitor_id IN (SELECT visitor_id");
    expect(calls[0]?.query_params.eventNames).toEqual(["purchase"]);
  });
});

describe("getRevenueBreakdown", () => {
  const breakdown = { ...range, currency: "EUR", limit: 10 };

  it("finds the source of a visit that began before the range, but only sums sales in it", async () => {
    const { ch, calls } = fakeClickhouse();

    await getRevenueBreakdown(ch, { ...breakdown, type: "channels" });

    const query = calls[0]?.query ?? "";

    // Midnight in Kolkata falls inside the UTC hour that a visit id covers.
    expect(query).toMatch(
      /FROM analytics\.events WHERE website_id = \{websiteId:UUID\} AND created_at >= toStartOfHour\(/,
    );
    expect(query).toMatch(
      /countIf\(website_id = \{websiteId:UUID\} AND created_at >= \{from:DateTime64\(3, 'UTC'\)\}/,
    );
  });

  it("credits sources to the visit's first pageview", async () => {
    const { ch, calls } = fakeClickhouse();

    await getRevenueBreakdown(ch, { ...breakdown, type: "utmCampaign" });

    expect(calls[0]?.query).toContain(
      "argMinIf(utm_campaign, created_at, event_type = 1)",
    );
    expect(calls[0]?.query).toContain("GROUP BY visit_id HAVING sales > 0");
    expect(calls[0]?.query_params).toMatchObject({
      currency: "EUR",
      limit: 10,
    });
  });

  it("credits pages to where the event fired", async () => {
    const { ch, calls } = fakeClickhouse();

    await getRevenueBreakdown(ch, { ...breakdown, type: "pages" });

    expect(calls[0]?.query).toContain("SELECT url_path AS value");
    expect(calls[0]?.query).not.toContain("argMinIf");
  });
});
