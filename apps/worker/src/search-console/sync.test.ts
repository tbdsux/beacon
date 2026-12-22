import { addDays, type SearchStatsRow } from "@beacon/db-clickhouse";
import { createGoogleApi } from "@beacon/shared/server";
import {
  FAKE_CLIENT,
  FAKE_SITES,
  startFakeSources,
} from "@beacon/shared/testing";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { syncSearchStats, type SearchStore } from "./sync";

let fake: Awaited<ReturnType<typeof startFakeSources>>;

beforeAll(async () => {
  fake = await startFakeSources();
  fake.state.refreshTokens.set("refresh", "scope");
});
afterAll(() => fake.close());

const today = new Date().toISOString().slice(0, 10);

/** Rows as search_stats holds them after its engine kept the newest of each key. */
function fakeStore() {
  const rows = new Map<string, SearchStatsRow>();
  const store: SearchStore = {
    days: () => {
      const complete = new Map<string, boolean>();

      for (const r of rows.values()) {
        complete.set(
          r.date,
          complete.get(r.date) === true || r.report === "total",
        );
      }

      return Promise.resolve(
        [...complete].map(([date, done]) => ({ date, complete: done })),
      );
    },
    insert: (batch) => {
      for (const r of batch) {
        rows.set([r.date, r.report, r.query, r.page].join("|"), r);
      }

      return Promise.resolve();
    },
    deleteOlder: (date, syncedAt) => {
      for (const [key, r] of rows) {
        if (r.date === date && r.synced_at < syncedAt) {
          rows.delete(key);
        }
      }

      return Promise.resolve();
    },
    progress: () => Promise.resolve(true),
  };

  return { rows, store };
}

const input = {
  websiteId: "w",
  linkId: "l",
  siteUrl: FAKE_SITES[1]!,
  today,
  retentionDays: 30,
};
const never = () => false;
const newApi = () =>
  createGoogleApi({ ...FAKE_CLIENT, testServer: fake.url }, "refresh");
const queries = () =>
  fake.state.requests.filter((r) => r.endsWith("/query")).length;

describe("syncSearchStats", () => {
  it("back-fills, then reads only the recent days again", async () => {
    const { rows, store } = fakeStore();

    await syncSearchStats(newApi(), store, input, never);

    const totals = () => [...rows.values()].filter((r) => r.report === "total");
    const clicks = totals().reduce((sum, r) => sum + r.clicks, 0);

    // 30 days of retention, of which Google has all but today and yesterday.
    expect(totals()).toHaveLength(28);

    fake.state.requests.length = 0;
    await syncSearchStats(newApi(), store, input, never);

    // The list of days (2 pages), then 3 reports of 2 pages for each of the last 10 days it has.
    expect(queries()).toBe(2 + 9 * 6);
    expect(totals()).toHaveLength(28);
    expect(totals().reduce((sum, r) => sum + r.clicks, 0)).toBe(clicks);
  });

  it("drops what Google no longer reports for a day", async () => {
    const { rows, store } = fakeStore();
    const date = addDays(today, -3);

    await store.insert([
      {
        website_id: "w",
        link_id: "l",
        date,
        report: "query",
        query: "withdrawn",
        page: "",
        clicks: 1,
        impressions: 1,
        position: 1,
        synced_at: new Date(0),
      },
    ]);
    await syncSearchStats(newApi(), store, input, never);

    expect([...rows.values()].some((r) => r.query === "withdrawn")).toBe(false);
    expect(rows.has([date, "query", "beacon analytics", ""].join("|"))).toBe(
      true,
    );
  });

  it("finishes a day that was cut short", async () => {
    const { rows, store } = fakeStore();
    const old = addDays(today, -20);
    // The connection drops before the oldest days get their totals.
    const flaky: SearchStore = {
      ...store,
      insert: (batch) =>
        batch[0]?.date === old && batch[0].report === "total"
          ? Promise.reject(new Error("connection lost"))
          : store.insert(batch),
    };

    await expect(
      syncSearchStats(newApi(), flaky, input, never),
    ).rejects.toThrow("connection lost");
    await syncSearchStats(newApi(), store, input, never);

    expect(rows.has([old, "total", "", ""].join("|"))).toBe(true);
    expect([...rows.values()].filter((r) => r.report === "total")).toHaveLength(
      28,
    );
  });
});
