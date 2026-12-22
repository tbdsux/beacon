import { randomUUID } from "node:crypto";
import { EventType } from "@beacon/shared";
import type { ClickHouseClient } from "@clickhouse/client";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { testSite, testUrl } from "./clickhouse-fixture";
import { getRetention, MAX_COHORTS } from "./retention";

const is = (value: string) => ({ op: "is" as const, values: [value] });

/** Answers the bounds query, then every other query with `cells`. */
function fakeClickhouse(bounds: object, cells: object[]) {
  const calls: { query: string; query_params: Record<string, unknown> }[] = [];
  const ch = {
    query: (args: (typeof calls)[number]) => {
      calls.push(args);

      return Promise.resolve({
        json: () => Promise.resolve(calls.length === 1 ? [bounds] : cells),
      });
    },
  } as unknown as ClickHouseClient;

  return { ch, calls };
}

describe("getRetention", () => {
  const q = {
    websiteId: randomUUID(),
    from: new Date("2026-01-01T00:00:00Z"),
    to: new Date("2026-12-31T00:00:00Z"),
    timeZone: "UTC",
  };

  it("starts at the first new user, fills later gaps and stops at the running period", async () => {
    const { ch } = fakeClickhouse(
      { first: "2025-10-01", last: "2026-02-01", current: "2026-02-01" },
      [
        { start: "2025-12-01", later: 0, users: 4 },
        { start: "2025-12-01", later: 2, users: 1 },
      ],
    );

    expect(await getRetention(ch, { ...q, period: "month" })).toEqual({
      cohorts: [
        { start: "2025-12-01", users: 4, returned: [0, 1], running: true },
        { start: "2026-01-01", users: 0, returned: [0], running: true },
        { start: "2026-02-01", users: 0, returned: [], running: true },
      ],
      listedFrom: null,
      identified: true,
    });
  });

  it("lists at most the latest cohorts and spills to disk", async () => {
    const { ch, calls } = fakeClickhouse(
      { first: "2026-01-01", last: "2026-12-30", current: "2026-12-30" },
      [{ start: "2026-11-01", later: 0, users: 1 }],
    );
    const { cohorts, listedFrom } = await getRetention(ch, {
      ...q,
      period: "day",
    });

    expect(cohorts).toHaveLength(MAX_COHORTS);
    expect(listedFrom).toBe("2026-11-01");
    expect(cohorts[0]?.start).toBe("2026-11-01");
    expect(cohorts.at(-1)?.start).toBe("2026-12-30");
    expect(calls[1]?.query).toContain("max_bytes_before_external_group_by");
  });
});

describe.skipIf(!testUrl)("retention in ClickHouse", () => {
  let site: ReturnType<typeof testSite>;
  const google = { referrer_domain: "google.com" };

  beforeAll(async () => {
    site = testSite();

    // New York: UTC-5 from November 1st, 2026.
    await site.insert([
      // First seen long before the range: never a new user.
      { visit: "o1", at: "2025-06-01T10:00:00Z", distinct_id: "old" },
      { visit: "o2", at: "2026-11-18T10:00:00Z", distinct_id: "old" },
      { visit: "o3", at: "2026-12-01T10:00:00Z", distinct_id: "old" },
      // Lands from Google, then signs in: only the second event is identified.
      { visit: "a1", at: "2026-11-17T10:00:00Z", url_path: "/", ...google },
      {
        visit: "a1",
        at: "2026-11-17T10:05:00Z",
        event_type: EventType.Identify,
        distinct_id: "alice",
      },
      { visit: "a2", at: "2026-11-25T10:00:00Z", distinct_id: "alice" },
      { visit: "a3", at: "2026-11-26T10:00:00Z", distinct_id: "alice" },
      { visit: "a4", at: "2026-12-09T10:00:00Z", distinct_id: "alice" },
      // Sunday 23:30, then Monday 00:30 in New York. UTC puts both on Monday.
      { visit: "b1", at: "2026-11-23T04:30:00Z", distinct_id: "bob" },
      {
        visit: "b2",
        at: "2026-11-23T05:30:00Z",
        distinct_id: "bob",
        ...google,
      },
      // A server-side event counts; an event type nobody judged yet does not.
      {
        visit: "c1",
        at: "2026-11-24T10:00:00Z",
        event_type: EventType.Custom,
        event_name: "invoice_paid",
        distinct_id: "carol",
      },
      {
        visit: "c2",
        at: "2026-12-01T10:00:00Z",
        event_type: 6,
        distinct_id: "carol",
      },
      { visit: "d1", at: "2026-12-15T10:00:00Z", distinct_id: "dave" },
      // After `now`, anonymous, and another site's.
      { visit: "f1", at: "2026-12-16T13:00:00Z", distinct_id: "future" },
      { visit: "n1", at: "2026-12-15T10:00:00Z" },
      {
        visit: "x1",
        at: "2026-12-15T10:00:00Z",
        distinct_id: "other",
        website_id: randomUUID(),
      },
    ]);
  });

  afterAll(() => site.close());

  // Wednesday, in the week of December 14th.
  const now = new Date("2026-12-16T12:00:00Z");
  const run = (q: Partial<Parameters<typeof getRetention>[1]> = {}) =>
    getRetention(site.ch, {
      websiteId: site.websiteId,
      from: new Date("2026-11-16T05:00:00Z"),
      to: new Date("2026-12-17T05:00:00Z"),
      timeZone: "America/New_York",
      period: "week",
      now,
      ...q,
    });

  it("groups users by the week they were first seen in the site's timezone", async () => {
    expect(await run()).toEqual({
      cohorts: [
        // alice and bob. Both back after a week, alice again after three.
        {
          start: "2026-11-16",
          users: 2,
          returned: [2, 0, 1, 0],
          running: true,
        },
        { start: "2026-11-23", users: 1, returned: [0, 0, 0], running: true },
        { start: "2026-11-30", users: 0, returned: [0, 0], running: true },
        { start: "2026-12-07", users: 0, returned: [0], running: true },
        { start: "2026-12-14", users: 1, returned: [], running: true },
      ],
      listedFrom: null,
      identified: true,
    });
    // In UTC bob is first seen on the Monday, so he moves to the next cohort.
    expect((await run({ timeZone: "UTC" })).cohorts.slice(0, 2)).toMatchObject([
      { start: "2026-11-16", users: 1, returned: [1, 0, 1, 0] },
      { start: "2026-11-23", users: 2, returned: [0, 0, 0] },
    ]);
  });

  it("counts cohorts whole and follows them past the range", async () => {
    // Thursday of the first week, after alice was first seen, to that Sunday.
    const { cohorts } = await run({
      from: new Date("2026-11-19T05:00:00Z"),
      to: new Date("2026-11-23T05:00:00Z"),
    });

    expect(cohorts).toMatchObject([
      { start: "2026-11-16", users: 2, returned: [2, 0, 1, 0] },
    ]);
  });

  it("filters users by the visit they were first identified in", async () => {
    const first = async (filters: Parameters<typeof run>[0]) =>
      (await run(filters)).cohorts[0];
    const alice = {
      start: "2026-11-16",
      users: 1,
      returned: [1, 0, 1, 0],
      running: true,
    };
    const bob = {
      start: "2026-11-16",
      users: 1,
      returned: [1, 0, 0, 0],
      running: true,
    };

    // Google sent alice's first visit (its referrer is on an anonymous event) and bob's second.
    expect(await first({ filters: { referrer: is("google.com") } })).toEqual(
      alice,
    );
    expect(await first({ filters: { channel: is("Organic search") } })).toEqual(
      alice,
    );
    expect(
      await first({
        filters: { referrer: { op: "isNot", values: ["google.com"] } },
      }),
    ).toEqual(bob);
  });

  it("follows days across a clock change and months across a year", async () => {
    const other = testSite();

    await other.insert([
      // 00:30 and 23:30 on the 25-hour November 1st, then the next day.
      { visit: "e1", at: "2026-11-01T04:30:00Z", distinct_id: "erin" },
      { visit: "e2", at: "2026-11-02T04:30:00Z", distinct_id: "erin" },
      { visit: "e3", at: "2026-11-02T05:30:00Z", distinct_id: "erin" },
      { visit: "e4", at: "2027-01-15T12:00:00Z", distinct_id: "erin" },
    ]);

    try {
      const q = {
        websiteId: other.websiteId,
        from: new Date("2026-11-01T04:00:00Z"),
        to: new Date("2026-11-03T05:00:00Z"),
        now: new Date("2027-01-20T12:00:00Z"),
      };
      const days = await run({ ...q, period: "day" });
      const months = await run({ ...q, period: "month" });

      expect(days.cohorts).toHaveLength(2);
      expect(days.cohorts[0]).toMatchObject({ start: "2026-11-01", users: 1 });
      expect(days.cohorts[0]?.returned.slice(0, 2)).toEqual([1, 0]);
      // Followed for its 14 days, all of them over.
      expect(days.cohorts[0]).toMatchObject({ running: false });
      expect(days.cohorts[0]?.returned).toHaveLength(14);
      expect(months.cohorts).toEqual([
        { start: "2026-11-01", users: 1, returned: [0, 1], running: true },
      ]);
    } finally {
      await other.close();
    }
  });

  it("tells a site without identified users from a range without new ones", async () => {
    expect(await run({ websiteId: randomUUID() })).toEqual({
      cohorts: [],
      listedFrom: null,
      identified: false,
    });
    expect(
      await run({
        from: new Date("2026-08-01T04:00:00Z"),
        to: new Date("2026-08-31T04:00:00Z"),
      }),
    ).toEqual({ cohorts: [], listedFrom: null, identified: true });
  });

  it("counts 404 pages and form submits as activity, but not engagement reports", async () => {
    const own = testSite();
    const back = (visit: string, event_type: EventType) => [
      { visit, at: "2026-11-17T10:00:00Z", distinct_id: visit },
      {
        visit: `${visit}2`,
        at: "2026-11-24T10:00:00Z",
        distinct_id: visit,
        event_type,
      },
    ];

    try {
      await own.insert([
        ...back("lost", EventType.NotFound),
        ...back("form", EventType.FormSubmit),
        ...back("idle", EventType.Engagement),
      ]);

      const { cohorts } = await getRetention(own.ch, {
        websiteId: own.websiteId,
        from: new Date("2026-11-16T00:00:00Z"),
        to: new Date("2026-11-23T00:00:00Z"),
        timeZone: "UTC",
        period: "week",
        now: new Date("2026-11-25T00:00:00Z"),
      });

      expect(cohorts).toMatchObject([{ users: 3, returned: [2] }]);
    } finally {
      await own.close();
    }
  });
});
