import { websites } from "@beacon/db-postgres";
import { describe, expect, it, vi } from "vitest";
import type { WorkerDeps } from "../lib/deps";
import { checkAnomalies } from "./notifications.worker";

const HOUR = 3_600_000;
const rule = (type: "spike" | "zero_traffic" | "vitals_regression") => ({
  id: "00000000-0000-4000-8000-000000000001",
  websiteId: "w1",
  type,
  channel: "webhook",
  isActive: true,
  config: { target: "https://example.com/hook" },
  lastTriggeredAt: null,
  website: { isActive: true, name: "Site" },
});

/** Active rules on site w1, site w2 paused, and ClickHouse answering `window`. */
function fakeDeps(r: object | object[], window: object, redis = {}) {
  const rules = [r].flat();
  const keys = new Map<string, unknown>(Object.entries(redis));
  const add = vi.fn();
  const query = vi.fn(() =>
    Promise.resolve({ json: () => Promise.resolve([window]) }),
  );
  const deps = {
    db: {
      query: { alertRules: { findMany: () => Promise.resolve(rules) } },
      select: () => ({
        from: (table: unknown) =>
          table === websites
            ? { where: () => Promise.resolve([{ id: "w2" }]) }
            : Promise.resolve([]),
      }),
      update: () => ({
        set: () => ({
          where: () => ({
            returning: () => Promise.resolve([{ id: "claimed" }]),
          }),
        }),
      }),
    },
    connection: {
      get: (k: string) => Promise.resolve(keys.get(k) ?? null),
      set: (k: string, v: unknown) => Promise.resolve(keys.set(k, v)),
    },
    clickhouse: { query },
    queues: { notifications: { add } },
    env: { APP_URL: "https://beacon.example.com" },
  } as unknown as WorkerDeps;

  return { deps, keys, add, query };
}

describe("checkAnomalies", () => {
  const young = { lastHour: 61, avgHour: 9, historySeconds: 540 };

  it("waits for an hour of history before judging spikes", async () => {
    const { deps, add } = fakeDeps(rule("spike"), young);

    expect(await checkAnomalies(deps)).toEqual({ checked: 1, fired: 0 });
    expect(add).not.toHaveBeenCalled();

    const aged = fakeDeps(rule("spike"), { ...young, historySeconds: 7200 });

    expect(await checkAnomalies(aged.deps)).toEqual({ checked: 1, fired: 1 });

    // No pageview since a recent pause: ClickHouse's minIfOrNull gives null history.
    const resumed = fakeDeps(rule("spike"), { ...young, historySeconds: null });

    expect(await checkAnomalies(resumed.deps)).toEqual({
      checked: 1,
      fired: 0,
    });
  });

  it("leaves other alert types to their own check", async () => {
    const quiet = { recent: 0, week: 10 };
    const { deps, add, query } = fakeDeps(rule("vitals_regression"), quiet);

    expect((await checkAnomalies(deps)).fired).toBe(0);
    expect(query).not.toHaveBeenCalled();
    expect(add).not.toHaveBeenCalled();
  });

  it("records paused sites and waits out a zero-traffic window after a resume", async () => {
    const { deps, keys, query } = fakeDeps(
      rule("zero_traffic"),
      { recent: 0, week: 10 },
      { "alerts:paused:w1": Date.now() - HOUR },
    );

    expect(await checkAnomalies(deps)).toEqual({ checked: 1, fired: 0 });
    expect(query).not.toHaveBeenCalled();
    expect(keys.has("alerts:paused:w2")).toBe(true);
  });
});

describe("checkAnomalies on metric rules", () => {
  const signup = { name: "Signup", type: "event", value: "signup" };
  const metricRule = (config: object, rest: object = {}) => ({
    ...rule("spike"),
    type: "metric",
    goal: null,
    website: {
      isActive: true,
      name: "Site",
      createdAt: new Date(Date.now() - 90 * 24 * HOUR),
    },
    ...rest,
    config: { target: "https://example.com/hook", windowHours: 168, ...config },
  });
  // "Signup conversion under 2% this week"
  const lowSignups = {
    metric: "goalConversionRate",
    direction: "below",
    threshold: 2,
  };
  const goalStats = (visitors: number, conversions: number) => ({
    visitors,
    conversions: [conversions],
    completions: [conversions],
  });

  it("fires past the threshold and says what it measured", async () => {
    const { deps, add, query } = fakeDeps(
      metricRule(
        {
          ...lowSignups,
          filters: { utmSource: { op: "isNot", values: ["ads", "x"] } },
        },
        { goal: signup },
      ),
      goalStats(1000, 14),
    );

    expect(await checkAnomalies(deps)).toEqual({ checked: 1, fired: 1 });
    expect(add).toHaveBeenCalledWith(
      "deliver-alert",
      {
        alertRuleId: "00000000-0000-4000-8000-000000000001",
        title: "Goal conversion rate for Signup below 2% on Site",
        message: [
          "Goal conversion rate: 1.4% over the last 7 days, from 1000 visitors.",
          "Filters: utm source is not ads, x",
          "",
          "https://beacon.example.com/websites/w1",
        ].join("\n"),
      },
      expect.anything(),
    );
    expect(JSON.stringify(query.mock.calls)).toContain('"f0":["ads","x"]');
  });

  it("stays quiet on the right side of the threshold or on too little traffic", async () => {
    const r = metricRule(lowSignups, { goal: signup });

    for (const stats of [goalStats(1000, 20), goalStats(49, 0)]) {
      const { deps } = fakeDeps(r, stats);

      expect(await checkAnomalies(deps)).toEqual({ checked: 1, fired: 0 });
    }
  });

  it("judges a page's web vitals on enough page loads", async () => {
    // "LCP on /pricing over 2.5 s"
    const r = metricRule({
      metric: "LCP",
      direction: "above",
      threshold: 2500,
      filters: { path: { op: "is", values: ["/pricing"] } },
    });
    const slow = fakeDeps(r, { metric: "LCP", p75: 2600, samples: 80 });
    const thin = fakeDeps(r, { metric: "LCP", p75: 2600, samples: 12 });

    expect(await checkAnomalies(slow.deps)).toEqual({ checked: 1, fired: 1 });
    expect(await checkAnomalies(thin.deps)).toEqual({ checked: 1, fired: 0 });
  });

  it("compares revenue in the rule's currency only", async () => {
    const r = metricRule({
      metric: "revenue",
      currency: "EUR",
      direction: "above",
      threshold: 100,
    });
    const euros = fakeDeps(r, { currency: "EUR", revenue: 250 });
    const dollars = fakeDeps(r, { currency: "USD", revenue: 250 });

    expect(await checkAnomalies(euros.deps)).toEqual({ checked: 1, fired: 1 });
    expect(await checkAnomalies(dollars.deps)).toEqual({
      checked: 1,
      fired: 0,
    });
  });

  it("alerts below only once the window holds full data", async () => {
    const few = { visitors: 3 };
    const config = { metric: "visitors", direction: "below", threshold: 10 };
    const newSite = metricRule(config, {
      website: { isActive: true, name: "Site", createdAt: new Date() },
    });
    const resumed = { "alerts:paused:w1": Date.now() - 24 * HOUR };

    for (const [r, redis, fired] of [
      [newSite, {}, 0],
      [metricRule(config), resumed, 0],
      [metricRule(config), {}, 1],
      // Above the threshold is true however little of the window has data.
      [metricRule({ ...config, direction: "above", threshold: 2 }), resumed, 1],
    ] as const) {
      const { deps } = fakeDeps(r, few, redis);

      expect(await checkAnomalies(deps)).toEqual({ checked: 1, fired });
    }
  });

  it("stays quiet for a whole window after firing", async () => {
    const fired = (hoursAgo: number) =>
      metricRule(lowSignups, {
        goal: signup,
        lastTriggeredAt: new Date(Date.now() - hoursAgo * HOUR),
      });
    const cooling = fakeDeps(fired(167), goalStats(1000, 1));
    const due = fakeDeps(fired(169), goalStats(1000, 1));

    expect(await checkAnomalies(cooling.deps)).toEqual({
      checked: 1,
      fired: 0,
    });
    expect(cooling.query).not.toHaveBeenCalled();
    expect(await checkAnomalies(due.deps)).toEqual({ checked: 1, fired: 1 });
  });

  it("leaves email rules alone while email is off", async () => {
    const { deps, query } = fakeDeps(
      metricRule(lowSignups, { goal: signup, channel: "email" }),
      goalStats(1000, 1),
    );

    expect(await checkAnomalies(deps)).toEqual({ checked: 1, fired: 0 });
    expect(query).not.toHaveBeenCalled();
  });

  it("checks the other rules when one fails, then fails the job", async () => {
    const r = metricRule(lowSignups, { goal: signup });
    const { deps, add, query } = fakeDeps([r, r], goalStats(1000, 1));

    query.mockRejectedValueOnce(new Error("Timeout exceeded"));

    await expect(checkAnomalies(deps)).rejects.toThrow(
      "1 alert rule(s) could not be checked: Error: Timeout exceeded",
    );
    expect(add).toHaveBeenCalledTimes(1);
  });
});
