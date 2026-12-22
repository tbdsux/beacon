import { annotations } from "@beacon/db-postgres";
import { describe, expect, it, vi } from "vitest";
import type { WorkerDeps } from "../lib/deps";
import { checkVitalsRegressions } from "./vitals-regression";

const HOUR = 3_600_000;
const RULE = "00000000-0000-4000-8000-000000000001";
const SITE = "00000000-0000-4000-8000-000000000002";
const DEPLOY = "00000000-0000-4000-8000-000000000003";
const KEY = `alerts:vitals:${RULE}:${DEPLOY}`;

const rule = (over = {}) => ({
  id: RULE,
  websiteId: SITE,
  type: "vitals_regression",
  channel: "webhook",
  isActive: true,
  createdAt: new Date(0),
  lastTriggeredAt: null,
  website: { id: SITE, isActive: true, name: "Acme" },
  ...over,
});
const change = (over = {}) => ({
  metric: "LCP",
  path: "/pricing",
  before: 2000,
  after: 3000,
  beforeSamples: 200,
  afterSamples: 200,
  pValue: 0.0001,
  /** Pages compared, on per-page rows. */
  pages: 1,
  ...over,
});

interface World {
  rules?: ReturnType<typeof rule>[];
  /** Hours since the deploy. */
  age?: number;
  description?: string | null;
  summary?: object[];
  routes?: object[];
}

/** One deploy with no other around it, and ClickHouse answering `summary` and `routes`. */
function fakeDeps({
  rules = [rule()],
  age = 5,
  description = "Load prices from the CMS\n\nCo-authored-by: someone",
  summary = [change()],
  routes = [change()],
}: World = {}) {
  const keys = new Map<string, unknown>();
  const add = vi.fn();
  const updated = vi.fn();
  const query = vi.fn(({ query: sql }: { query: string }) =>
    Promise.resolve({
      json: () =>
        Promise.resolve(sql.includes("GROUP BY path") ? routes : summary),
    }),
  );
  const deploy = {
    id: DEPLOY,
    websiteId: SITE,
    title: "v2.4.0",
    description,
    category: "deploy",
    occurredAt: new Date(Date.now() - age * HOUR),
  };
  const deps = {
    env: { APP_URL: "https://beacon.test" },
    db: {
      query: { alertRules: { findMany: () => Promise.resolve(rules) } },
      select: (columns?: object) => ({
        from: (table: unknown) =>
          table === annotations
            ? {
                where: () => ({
                  // With columns it is the search for neighboring deploys.
                  orderBy: () =>
                    columns
                      ? { limit: () => Promise.resolve([]) }
                      : Promise.resolve([deploy]),
                }),
              }
            : Promise.resolve([]),
      }),
      update: () => ({ set: () => ({ where: updated }) }),
    },
    connection: {
      exists: (k: string) => Promise.resolve(keys.has(k) ? 1 : 0),
      set: (k: string, v: unknown) => Promise.resolve(keys.set(k, v)),
    },
    clickhouse: { query },
    queues: { notifications: { add } },
  } as unknown as WorkerDeps;

  return { deps, keys, add, query, updated };
}

describe("checkVitalsRegressions", () => {
  it("alerts once per deploy, naming the deploy, the metric and the worst pages", async () => {
    const { deps, add, updated } = fakeDeps();

    expect(await checkVitalsRegressions(deps)).toEqual({
      checked: 1,
      fired: 1,
    });
    expect(updated).toHaveBeenCalledOnce();

    const [name, data, opts] = add.mock.calls[0] as [
      string,
      { alertRuleId: string; title: string; message: string },
      { jobId: string },
    ];

    expect(name).toBe("deliver-alert");
    expect(opts.jobId).toBe(`alert-${RULE}-${DEPLOY}`);
    expect(data.alertRuleId).toBe(RULE);
    expect(data.title).toBe("LCP got worse on Acme after v2.4.0");
    expect(data.message).toContain("v2.4.0 (Load prices from the CMS), ");
    expect(data.message).toContain("LCP p75 2000 ms → 3000 ms (+50%)");
    expect(data.message).toContain("  /pricing: LCP p75 2000 ms → 3000 ms");
    expect(data.message).toContain(
      `https://beacon.test/websites/${SITE}?tab=vitals&range=30d&deploy=${DEPLOY}`,
    );
    expect(data.message).not.toContain("Co-authored-by");

    expect(await checkVitalsRegressions(deps)).toEqual({
      checked: 1,
      fired: 0,
    });
    expect(add).toHaveBeenCalledOnce();
  });

  it("keeps watching a deploy until its comparison closes", async () => {
    const steady = [change({ after: 2100 })];
    const open = fakeDeps({ summary: steady });

    expect((await checkVitalsRegressions(open.deps)).fired).toBe(0);
    expect(open.keys.has(KEY)).toBe(false);

    const closed = fakeDeps({ summary: steady, age: 7.5 * 24 });

    expect((await checkVitalsRegressions(closed.deps)).fired).toBe(0);
    expect(closed.keys.has(KEY)).toBe(true);
    expect(closed.add).not.toHaveBeenCalled();
  });

  it("needs a relative and an absolute change, and enough page loads", async () => {
    for (const weak of [
      // 15%.
      change({ after: 2300 }),
      // 50%, but 30 ms.
      change({ metric: "INP", before: 60, after: 90 }),
      change({ afterSamples: 99 }),
      change({ pValue: 0.005 }),
      // Better, not worse.
      change({ before: 3000, after: 2000 }),
    ]) {
      const { deps, add } = fakeDeps({ summary: [weak] });

      await checkVitalsRegressions(deps);
      expect(add).not.toHaveBeenCalled();
    }
  });

  it("skips paused websites, and email rules while email is off", async () => {
    for (const skipped of [
      rule({ website: { id: SITE, isActive: false, name: "Acme" } }),
      rule({ channel: "email" }),
    ]) {
      const { deps, keys, add } = fakeDeps({ rules: [skipped] });

      expect(await checkVitalsRegressions(deps)).toEqual({
        checked: 0,
        fired: 0,
      });
      expect(add).not.toHaveBeenCalled();
      expect(keys.size).toBe(0);
    }
  });

  it("compares a deploy once for all rules of its website", async () => {
    const other = rule({ id: "00000000-0000-4000-8000-000000000009" });
    const { deps, add, query } = fakeDeps({ rules: [rule(), other] });

    expect((await checkVitalsRegressions(deps)).fired).toBe(2);
    expect(add).toHaveBeenCalledTimes(2);
    expect(query).toHaveBeenCalledTimes(2);
  });

  it("keeps the longest names and paths within a message", async () => {
    const path = `/${"a".repeat(499)}`;
    const { deps, add } = fakeDeps({
      description: "d".repeat(2000),
      summary: ["LCP", "INP", "CLS", "TTFB"].map((metric) =>
        change({ metric }),
      ),
      routes: Array.from({ length: 20 }, () => change({ path })),
    });

    await checkVitalsRegressions(deps);

    const { message } = (add.mock.calls[0] as [string, { message: string }])[1];

    // Discord's limit is 2,000 with the title; the link is the last line.
    expect(message.length).toBeLessThan(1700);
  });
});
