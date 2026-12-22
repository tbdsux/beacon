import type { ClickHouseClient } from "@clickhouse/client";
import { describe, expect, it } from "vitest";
import { getGoalStats } from "./goals";

/** Records each query and answers with `rows`. */
function fakeClickhouse(rows: object[] = []) {
  const calls: { query: string; query_params: Record<string, unknown> }[] = [];
  const ch = {
    query: (args: (typeof calls)[number]) => {
      calls.push(args);

      return Promise.resolve({ json: () => Promise.resolve(rows) });
    },
  } as unknown as ClickHouseClient;

  return { ch, calls };
}

const range = {
  websiteId: "00000000-0000-4000-8000-000000000001",
  from: new Date("2026-06-01T10:00:00Z"),
  to: new Date("2026-06-01T12:00:00Z"),
};
const signup = { type: "event" as const, value: "signup" };
const docs = { type: "pageview" as const, value: "/docs/*" };

describe("getGoalStats", () => {
  it("asks nothing without goals", async () => {
    const { ch, calls } = fakeClickhouse();

    expect(await getGoalStats(ch, { ...range, goals: [] })).toEqual([]);
    expect(calls).toHaveLength(0);
  });

  it("leaves engagement reports out of the visitors", async () => {
    const { ch, calls } = fakeClickhouse();

    await getGoalStats(ch, { ...range, goals: [signup] });

    // A report sent after a change of network carries another visitor id.
    expect(calls[0]?.query).toMatch(
      /created_at < \{to:DateTime64\(3, 'UTC'\)\} AND event_type != 6\s+GROUP BY visitor_id/,
    );
  });

  it("matches every goal in one scan and rates it out of all visitors", async () => {
    const { ch, calls } = fakeClickhouse([
      { visitors: 200, conversions: [3, 50], completions: [4, 90] },
    ]);

    expect(await getGoalStats(ch, { ...range, goals: [signup, docs] })).toEqual(
      [
        {
          visitors: 200,
          conversions: 3,
          completions: 4,
          conversionRate: 0.015,
        },
        {
          visitors: 200,
          conversions: 50,
          completions: 90,
          conversionRate: 0.25,
        },
      ],
    );
    expect(calls).toHaveLength(1);
    expect(calls[0]?.query).toContain("event_name = {g0:String}");
    expect(calls[0]?.query).toContain("startsWith(url_path, {g1:String})");
    expect(calls[0]?.query_params).toMatchObject({
      g0: "signup",
      g1: "/docs/",
    });
  });

  it("reports zero, not a division by zero, without visitors", async () => {
    const { ch } = fakeClickhouse([
      { visitors: 0, conversions: [], completions: [] },
    ]);

    expect(await getGoalStats(ch, { ...range, goals: [signup] })).toEqual([
      { visitors: 0, conversions: 0, completions: 0, conversionRate: 0 },
    ]);
  });

  it("filters visitors, not the goal's own events", async () => {
    const { ch, calls } = fakeClickhouse();

    await getGoalStats(ch, {
      ...range,
      filters: { referrer: { op: "is", values: ["google.com"] } },
      goals: [signup],
    });

    const query = calls[0]?.query ?? "";

    expect(/WHERE (.*?) GROUP BY/s.exec(query)?.[1]).not.toContain(
      "referrer_domain",
    );
    expect(query).toContain(
      "HAVING countIf(referrer_domain IN {f0:Array(String)}) > 0",
    );
  });
});
