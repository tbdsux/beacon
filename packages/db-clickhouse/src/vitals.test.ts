import type { ClickHouseClient } from "@clickhouse/client";
import { describe, expect, it } from "vitest";
import { getVitalCauses } from "./vitals";

const range = {
  websiteId: "00000000-0000-4000-8000-000000000001",
  from: new Date("2026-06-09T12:00:00Z"),
  to: new Date("2026-06-11T12:00:00Z"),
};

/** Answers every query with `result` and records it. */
function fakeClickhouse(result: unknown[] = []) {
  const calls: { query: string; query_params: Record<string, unknown> }[] = [];
  const ch = {
    query: (args: (typeof calls)[number]) => {
      calls.push(args);

      return Promise.resolve({ json: () => Promise.resolve(result) });
    },
  } as unknown as ClickHouseClient;

  return { ch, calls };
}

describe("filters", () => {
  const isNot = { op: "isNot" as const, values: ["/a"] };

  it("matches negated filters per row, since vitals belong to no visit", async () => {
    const { ch, calls } = fakeClickhouse();

    await getVitalCauses(ch, { ...range, filters: { path: isNot } });

    expect(calls).toHaveLength(1);

    for (const { query, query_params } of calls) {
      expect(query).toContain("url_path NOT IN {f0:Array(String)}");
      expect(query).not.toContain("visit_id");
      expect(query_params).toMatchObject({ f0: ["/a"] });
    }
  });

  it("reports nothing under a filter vitals do not have", async () => {
    const { ch, calls } = fakeClickhouse();
    const filters = { referrer: { op: "is" as const, values: ["x.com"] } };

    expect(await getVitalCauses(ch, { ...range, filters })).toEqual([]);
    expect(calls).toHaveLength(0);
  });
});

describe("getVitalCauses", () => {
  it("takes the cause of the value each page load ended with", async () => {
    const { ch, calls } = fakeClickhouse();

    await getVitalCauses(ch, range);

    expect(calls[0]?.query).toContain(
      "argMax((target, target_url, interaction_type), metric_value) AS cause",
    );
  });
});
