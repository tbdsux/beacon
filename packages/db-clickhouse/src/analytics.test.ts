import type { Filters, MetricType } from "@beacon/shared";
import type { ClickHouseClient } from "@clickhouse/client";
import { describe, expect, it } from "vitest";
import {
  getFunnel,
  getMetric,
  getOverview,
  getTimeseries,
  getWebVitals,
  isWholeHourOffset,
  MAX_FUNNEL_STEPS,
} from "./analytics";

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

const is = (...values: string[]) => ({ op: "is" as const, values });

const WEBSITE = "website_id = {websiteId:UUID}";
const IN_RANGE = `${WEBSITE} AND created_at >= {from:DateTime64(3, 'UTC')} AND created_at < {to:DateTime64(3, 'UTC')}`;
/** The UTC hours the range touches: ids of visits change on the UTC hour, so no visit is cut. */
const WHOLE_VISITS = `${WEBSITE} AND created_at >= toStartOfHour({from:DateTime64(3, 'UTC')}) AND toStartOfHour(created_at) < {to:DateTime64(3, 'UTC')}`;

describe("filters", () => {
  it("binds known filter keys and ignores inherited ones", async () => {
    const { ch, calls } = fakeClickhouse();
    const filters = JSON.parse(
      '{"__proto__": {"op": "is", "values": ["x"]}, "constructor": {"op": "is", "values": ["y"]}, "country": {"op": "is", "values": ["US"]}}',
    ) as Filters;

    await getMetric(ch, { ...range, filters, type: "pages", limit: 10 });

    expect(calls[0]?.query).toContain(
      "toStringCutToZero(country) IN {f0:Array(String)}",
    );
    expect(calls[0]?.query).not.toContain("[object");
    expect(calls[0]?.query_params).toEqual({
      ...range,
      f0: ["US"],
      limit: 10,
    });
  });

  it("supports each operator with several values", async () => {
    const { ch, calls } = fakeClickhouse();

    await getMetric(ch, {
      ...range,
      filters: {
        path: { op: "isNot", values: ["/a", "/b"] },
        referrer: { op: "contains", values: ["google"] },
        browser: { op: "notContains", values: ["bot"] },
      },
      type: "pages",
      limit: 10,
    });

    const query = calls[0]?.query ?? "";
    const visitsWith = (match: string) =>
      `visit_id NOT IN (SELECT visit_id FROM analytics.events WHERE ${WHOLE_VISITS} AND ${match})`;

    // Negated filters drop the visits that have a matching event.
    expect(query).toContain(visitsWith("url_path IN {f0:Array(String)}"));
    expect(query).toContain(
      "multiSearchAnyCaseInsensitiveUTF8(referrer_domain, {f1:Array(String)})",
    );
    expect(query).toContain(
      visitsWith(
        "multiSearchAnyCaseInsensitiveUTF8(browser, {f2:Array(String)})",
      ),
    );
    expect(query).not.toContain("NOT multiSearch");
    expect(calls[0]?.query_params.f0).toEqual(["/a", "/b"]);
  });

  it("binds event property names instead of inlining them", async () => {
    const { ch, calls } = fakeClickhouse();

    await getMetric(ch, {
      ...range,
      filters: { "prop:plan'] OR 1=1 --": is("pro") },
      type: "events",
      limit: 10,
    });

    expect(calls[0]?.query).toContain(
      "event_props[{fk0:String}] IN {f0:Array(String)}",
    );
    expect(calls[0]?.query).not.toContain("OR 1=1");
    expect(calls[0]?.query_params.fk0).toBe("plan'] OR 1=1 --");
  });

  it("matches a channel on the visit's first pageview", async () => {
    const { ch, calls } = fakeClickhouse();

    await getMetric(ch, {
      ...range,
      filters: { channel: is("Organic search") },
      type: "pages",
      limit: 10,
    });

    expect(calls[0]?.query).toMatch(
      /visit_id IN \(SELECT visit_id FROM analytics\.events WHERE .* GROUP BY visit_id HAVING argMin\(multiIf\(/s,
    );
  });
});

describe("getMetric", () => {
  it("leaves out visits without a path from entry and exit pages", async () => {
    const { ch, calls } = fakeClickhouse();

    await getMetric(ch, { ...range, type: "entry", limit: 10 });

    expect(calls[0]?.query).toContain("WHERE path != ''");
  });

  it("describes whole visits in channels, entry and exit pages, picked by range and filter", async () => {
    for (const [type, value] of [
      ["channels", "argMinIf(multiIf("],
      ["entry", "argMinIf(url_path, created_at, event_type = 1)"],
      ["exit", "argMaxIf(url_path, created_at, event_type = 1)"],
    ] as const) {
      const { ch, calls } = fakeClickhouse();

      await getMetric(ch, {
        ...range,
        filters: { path: is("/pricing") },
        type,
        limit: 10,
      });

      const query = calls[0]?.query ?? "";

      expect(query).toContain(value);
      expect(/WHERE (.*?)\s+GROUP BY/s.exec(query)?.[1]).toBe(WHOLE_VISITS);
      expect(query).toContain(
        `countIf(event_type != 6 AND ${IN_RANGE} AND url_path IN {f0:Array(String)}) > 0`,
      );
    }
  });

  it("lets event filters pick visits where a breakdown's own events cannot match them", async () => {
    const conditions = async (type: MetricType, filters: Filters) => {
      const { ch, calls } = fakeClickhouse();

      await getMetric(ch, { ...range, filters, type, limit: 10 });

      return /WHERE (.*) AND value != ''/s.exec(calls[0]?.query ?? "")?.[1];
    };

    const event = "event_name IN {f0:Array(String)}";
    const path = "url_path IN {f1:Array(String)}";
    const url = "event_props[{fk0:String}] IN {f0:Array(String)}";
    const visitsWith = (match: string) =>
      `visit_id IN (SELECT visit_id FROM analytics.events WHERE ${IN_RANGE} AND ${match} AND event_type != 6)`;

    // One event must match all filters, as in getOverview; the page filter still picks pageviews.
    expect(
      await conditions("pages", { event: is("signup"), path: is("/pricing") }),
    ).toBe(
      `${IN_RANGE} AND ${path} AND ${visitsWith(`${event} AND ${path}`)} AND event_type = 1`,
    );
    expect(await conditions("referrers", { "prop:url": is("x") })).toBe(
      `${IN_RANGE} AND ${visitsWith(url)} AND event_type = 1`,
    );
    expect(await conditions("outbound", { event: is("signup") })).toBe(
      `${IN_RANGE} AND ${visitsWith(event)} AND event_type = 4`,
    );
    // These events carry the filtered value themselves.
    expect(await conditions("outbound", { "prop:url": is("x") })).toBe(
      `${IN_RANGE} AND ${url} AND event_type = 4`,
    );
    expect(await conditions("events", { event: is("signup") })).toBe(
      `${IN_RANGE} AND ${event} AND event_type = 2`,
    );
    expect(await conditions("browsers", { event: is("signup") })).toBe(
      `${IN_RANGE} AND ${event} AND event_type != 6`,
    );
  });

  it("adds a goal's conversions, matched per visitor and without the row's filters", async () => {
    for (const type of ["referrers", "entry", "channels"] as const) {
      const { ch, calls } = fakeClickhouse();
      const input = {
        ...range,
        filters: { referrer: is("google.com") },
        type,
        limit: 10,
      };

      await getMetric(ch, input);
      await getMetric(ch, {
        ...input,
        goal: { type: "event", value: "signup" },
      });

      expect(calls[0]?.query).not.toContain("conversions");

      const query = calls[1]?.query ?? "";
      const converters =
        /visitor_id IN \(SELECT (.*?)\)\) AS conversions/s.exec(query)?.[1];

      expect(converters).toContain("event_name = {goal:String}");
      expect(converters).not.toContain("referrer_domain");
      expect(query).toContain("AS conversionRate");
      expect(calls[1]?.query_params.goal).toBe("signup");
    }
  });
});

describe("getOverview", () => {
  it("picks visits by range and filter but measures bounce and duration on whole visits", async () => {
    const { ch, calls } = fakeClickhouse();

    await getOverview(ch, { ...range, filters: { path: is("/pricing") } });

    const query = calls[0]?.query ?? "";
    const matched = `${IN_RANGE} AND url_path IN {f0:Array(String)}`;

    expect(/WHERE (.*?) GROUP BY/s.exec(query)?.[1]).toBe(WHOLE_VISITS);
    expect(query).toContain(
      `HAVING countIf(event_type != 6 AND ${matched}) > 0`,
    );
    expect(query).toContain(
      `countIf(event_type = 1 AND ${matched}) AS matched_pv`,
    );
  });
});

describe("getTimeseries", () => {
  const query = async (from: string, timeZone = "UTC") => {
    const { ch, calls } = fakeClickhouse();

    await getTimeseries(ch, {
      ...range,
      from: new Date(from),
      timeZone,
      granularity: "hour",
    });

    return calls[0]?.query ?? "";
  };

  it("reads the hourly rollup only for UTC-hour bounds in a whole-hour zone", async () => {
    expect(await query("2026-06-01T10:00:00Z")).toContain(
      "analytics.hourly_stats",
    );
    expect(await query("2026-06-01T10:30:00Z")).toContain("analytics.events");
    expect(await query("2026-06-01T10:00:00.001Z")).toContain(
      "analytics.events",
    );
    expect(await query("2026-06-01T10:00:00Z", "Asia/Kolkata")).toContain(
      "analytics.events",
    );
  });

  it("returns no numbers for buckets that start in the future", async () => {
    // Both sides are site-local wall-clock times.
    const future =
      "bucket > toDateTime(toUnixTimestamp(now()) + timeZoneOffset(toTimeZone(now(), {tz:String})), 'UTC')";

    expect(await query("2026-06-01T10:00:00Z")).toContain(
      `if(${future}, NULL, pageviews) AS pageviews, if(${future}, NULL, visitors) AS visitors`,
    );
  });
});

describe("isWholeHourOffset", () => {
  it("detects half-hour timezones that cannot use the UTC hourly rollup", () => {
    const from = new Date("2026-06-01T00:00:00Z");
    const to = new Date("2026-06-02T00:00:00Z");

    expect(isWholeHourOffset("UTC", from, to)).toBe(true);
    expect(isWholeHourOffset("America/New_York", from, to)).toBe(true);
    expect(isWholeHourOffset("Asia/Kolkata", from, to)).toBe(false);
    expect(isWholeHourOffset("Asia/Kathmandu", from, to)).toBe(false);
  });

  it("checks the whole range, not just its ends", () => {
    // Lord Howe is +11:00 in its summer and +10:30 in winter.
    const from = new Date("2026-01-15T00:00:00Z");
    const to = new Date("2026-12-15T00:00:00Z");

    expect(isWholeHourOffset("Australia/Lord_Howe", from, from)).toBe(true);
    expect(isWholeHourOffset("Australia/Lord_Howe", to, to)).toBe(true);
    expect(isWholeHourOffset("Australia/Lord_Howe", from, to)).toBe(false);
  });

  it("returns false for zones the runtime does not know", () => {
    expect(isWholeHourOffset("Not/AZone", range.from, range.to)).toBe(false);
  });
});

describe("getFunnel", () => {
  const step = { type: "pageview" as const, value: "/" };

  it("returns nothing for no steps and rejects more than windowFunnel takes", async () => {
    const { ch, calls } = fakeClickhouse();

    expect(
      await getFunnel(ch, { ...range, steps: [], windowSeconds: 60 }),
    ).toEqual([]);
    await expect(
      getFunnel(ch, {
        ...range,
        steps: Array.from({ length: MAX_FUNNEL_STEPS + 1 }, () => step),
        windowSeconds: 60,
      }),
    ).rejects.toThrow();
    expect(calls).toHaveLength(0);
  });

  it("uses millisecond timestamps and applies filters per visitor", async () => {
    const { ch, calls } = fakeClickhouse();

    await getFunnel(ch, {
      ...range,
      filters: { country: is("US") },
      steps: [step, { type: "event", value: "signup" }],
      windowSeconds: 60,
    });

    expect(calls[0]?.query).toContain("toUnixTimestamp64Milli(created_at)");
    expect(calls[0]?.query).toContain(
      "HAVING countIf(toStringCutToZero(country) IN {f0:Array(String)}) > 0",
    );
    expect(calls[0]?.query_params.window).toBe(60_000);
  });
});

describe("getWebVitals", () => {
  it("applies the filters web_vitals has and reports nothing for the rest", async () => {
    const { ch, calls } = fakeClickhouse();

    await getWebVitals(ch, { ...range, filters: { path: is("/pricing") } });
    expect(calls[0]?.query).toContain("url_path IN {f0:Array(String)}");

    calls.length = 0;
    expect(
      await getWebVitals(ch, {
        ...range,
        filters: { referrer: is("google.com") },
      }),
    ).toEqual({ summary: [], pages: [], unsupportedFilter: true });
    expect(calls).toHaveLength(0);
  });

  it("matches negated filters per row, since vitals belong to no visit", async () => {
    const { ch, calls } = fakeClickhouse();

    await getWebVitals(ch, {
      ...range,
      filters: { path: { op: "isNot", values: ["/a"] } },
    });

    expect(calls[0]?.query).toContain("url_path NOT IN {f0:Array(String)}");
    expect(calls[0]?.query).not.toContain("visit_id");
  });
});
