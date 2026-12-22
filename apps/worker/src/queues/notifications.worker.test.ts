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

/** One active rule on site w1, site w2 paused, and ClickHouse answering `window`. */
function fakeDeps(r: ReturnType<typeof rule>, window: object, redis = {}) {
  const keys = new Map<string, unknown>(Object.entries(redis));
  const add = vi.fn();
  const query = vi.fn(() =>
    Promise.resolve({ json: () => Promise.resolve([window]) }),
  );
  const deps = {
    db: {
      query: { alertRules: { findMany: () => Promise.resolve([r]) } },
      select: () => ({
        from: (table: unknown) =>
          table === websites
            ? { where: () => Promise.resolve([{ id: "w2" }]) }
            : Promise.resolve([]),
      }),
      update: () => ({
        set: () => ({
          where: () => ({ returning: () => Promise.resolve([{ id: r.id }]) }),
        }),
      }),
    },
    connection: {
      get: (k: string) => Promise.resolve(keys.get(k) ?? null),
      set: (k: string, v: unknown) => Promise.resolve(keys.set(k, v)),
    },
    clickhouse: { query },
    queues: { notifications: { add } },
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
