import type { ClickHouseClient } from "@clickhouse/client";
import { describe, expect, it } from "vitest";
import { deployRange, getVitalCauses, getVitalChanges, judge } from "./vitals";

const at = new Date("2026-06-10T12:00:00Z");
const range = {
  websiteId: "00000000-0000-4000-8000-000000000001",
  from: new Date("2026-06-09T12:00:00Z"),
  to: new Date("2026-06-11T12:00:00Z"),
};
const hours = (n: number) => new Date(at.getTime() + n * 3_600_000);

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

describe("deployRange", () => {
  it("looks 7 days each way when no other deploy is near", () => {
    expect(deployRange(at, {}, hours(24 * 30))).toEqual({
      from: hours(-24 * 7),
      to: hours(24 * 7),
      complete: true,
    });
  });

  it("stops both sides at the nearer deploy, keeping them equal", () => {
    const now = hours(24 * 30);

    expect(
      deployRange(at, { previous: hours(-5), next: hours(48) }, now),
    ).toEqual({ from: hours(-5), to: hours(5), complete: true });
    expect(
      deployRange(at, { previous: hours(-48), next: hours(3) }, now),
    ).toEqual({ from: hours(-3), to: hours(3), complete: true });
  });

  it("grows with a recent deploy and is empty for a planned one", () => {
    expect(deployRange(at, { previous: hours(-48) }, hours(2))).toEqual({
      from: hours(-2),
      to: hours(2),
      complete: false,
    });
    expect(deployRange(at, {}, hours(-2))).toEqual({
      from: at,
      to: at,
      complete: false,
    });
  });
});

describe("judge", () => {
  const lcp = {
    metric: "LCP",
    before: 2000,
    after: 3000,
    beforeSamples: 500,
    afterSamples: 500,
    pValue: 0.0001,
  };

  it("names a clear change", () => {
    expect(judge(lcp)).toBe("worse");
    expect(judge({ ...lcp, before: 3000, after: 2000 })).toBe("better");
    // No shift at all before: there is no percentage, but the change is real.
    expect(judge({ ...lcp, metric: "CLS", before: 0, after: 0.2 })).toBe(
      "worse",
    );
  });

  it("does not blame a deploy for small or random changes", () => {
    // 5% and 150 ms.
    expect(judge({ ...lcp, before: 3000, after: 3150 })).toBe("same");
    // 25%, but 20 ms.
    expect(judge({ ...lcp, metric: "INP", before: 80, after: 100 })).toBe(
      "same",
    );
    expect(judge({ ...lcp, pValue: 0.2 })).toBe("same");
    expect(judge({ ...lcp, pValue: null })).toBe("same");
  });

  it("needs enough page loads on both sides", () => {
    const few = 29;

    expect(judge({ ...lcp, beforeSamples: few })).toBe("insufficient");
    expect(judge({ ...lcp, afterSamples: few })).toBe("insufficient");
    expect(judge({ ...lcp, before: null, beforeSamples: 0 })).toBe(
      "insufficient",
    );
  });
});

describe("getVitalChanges", () => {
  it("compares page loads by their first report and hides the test's p-value", async () => {
    const { ch, calls } = fakeClickhouse([
      {
        metric: "LCP",
        before: 2000,
        after: 3000,
        beforeSamples: 90,
        afterSamples: 90,
        pValue: 0.001,
        pages: 1,
      },
    ]);
    const { summary } = await getVitalChanges(ch, { ...range, deployedAt: at });

    expect(summary).toHaveLength(1);
    expect(summary[0]).toMatchObject({
      metric: "LCP",
      before: 2000,
      after: 3000,
      beforeSamples: 90,
      afterSamples: 90,
      verdict: "worse",
    });
    expect(summary[0]).not.toHaveProperty("pValue");
    expect(calls).toHaveLength(2);

    // The same numbers are too few page loads for an alert.
    const strict = await getVitalChanges(ch, {
      ...range,
      deployedAt: at,
      strict: true,
    });

    expect(strict.summary[0]?.verdict).toBe("insufficient");
    expect(strict.routes[0]?.verdict).toBe("worse");

    for (const { query, query_params } of calls) {
      expect(query).toContain("min(created_at) >= {deployedAt:DateTime64");
      expect(query).toContain("cityHash64(page_load_id, metric_name) AS load");
      expect(query_params).toMatchObject({ ...range, deployedAt: at });
    }
  });
});

describe("getVitalChanges for pages", () => {
  it("asks for more certainty the more pages it compares", async () => {
    const verdictAmong = async (pages: number) => {
      const { ch } = fakeClickhouse([
        {
          path: "/a",
          metric: "LCP",
          before: 2000,
          after: 3000,
          beforeSamples: 90,
          afterSamples: 90,
          pValue: 0.005,
          pages,
        },
      ]);
      const { routes } = await getVitalChanges(ch, {
        ...range,
        deployedAt: at,
      });

      expect(routes[0]).not.toHaveProperty("pages");

      return routes[0]?.verdict;
    };

    expect(await verdictAmong(1)).toBe("worse");
    // About 1 in 200 unchanged pages scores this by chance.
    expect(await verdictAmong(300)).toBe("same");
  });
});

describe("filters", () => {
  const isNot = { op: "isNot" as const, values: ["/a"] };

  it("matches negated filters per row, since vitals belong to no visit", async () => {
    const { ch, calls } = fakeClickhouse();

    await getVitalChanges(ch, {
      ...range,
      deployedAt: at,
      filters: { path: isNot },
    });
    await getVitalCauses(ch, { ...range, filters: { path: isNot } });

    expect(calls).toHaveLength(3);

    for (const { query, query_params } of calls) {
      expect(query).toContain("url_path NOT IN {f0:Array(String)}");
      expect(query).not.toContain("visit_id");
      expect(query_params).toMatchObject({ f0: ["/a"] });
    }
  });

  it("reports nothing under a filter vitals do not have", async () => {
    const { ch, calls } = fakeClickhouse();
    const filters = { referrer: { op: "is" as const, values: ["x.com"] } };

    expect(
      await getVitalChanges(ch, { ...range, deployedAt: at, filters }),
    ).toEqual({ summary: [], routes: [] });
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
