import type { ClickHouseClient } from "@clickhouse/client";
import { describe, expect, it } from "vitest";
import {
  getEventProperties,
  getFunnel,
  getLiveEvents,
  getMetric,
  getOverview,
  getRealtime,
  getTimeseries,
  getWebsiteSummaries,
} from "./analytics";
import { getPageEngagement } from "./engagement";
import { getJsErrors } from "./errors";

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
  from: new Date("2026-06-01T10:30:00Z"),
  to: new Date("2026-06-01T12:00:00Z"),
};
const is = (...values: string[]) => ({ op: "is" as const, values });

describe("engagement rows", () => {
  it("never count as a visit, visitor or event", async () => {
    const { ch, calls } = fakeClickhouse();

    await getOverview(ch, range);
    await getTimeseries(ch, { ...range, timeZone: "UTC", granularity: "hour" });
    await getLiveEvents(ch, range.websiteId);
    await getRealtime(ch, range.websiteId);
    await getWebsiteSummaries(ch, [range.websiteId]);
    await getEventProperties(ch, { ...range, eventName: "x" });
    await getFunnel(ch, {
      ...range,
      steps: [{ type: "pageview", value: "/" }],
      windowSeconds: 60,
    });

    for (const type of ["browsers", "countries", "pages", "entry"] as const) {
      await getMetric(ch, { ...range, type, limit: 10 });
    }

    for (const { query } of calls) {
      // Either everything but engagement, or only the types it names.
      expect(query).toMatch(
        /(AND|HAVING countIf\() ?event_type != 6|AND \(?\(?event_type = \d/,
      );
    }
  });

  it("follow the pageviews a filter picks", async () => {
    const { ch, calls } = fakeClickhouse();

    await getPageEngagement(ch, { ...range, limit: 10 });
    await getPageEngagement(ch, {
      ...range,
      filters: { title: is("Pricing") },
      limit: 10,
    });

    expect(calls[0]?.query).toContain("event_type IN (1, 6)");
    expect(calls[1]?.query).toMatch(
      /event_type = 6 AND \(visit_id, url_path\) IN\s+\(SELECT .* page_title IN \{f0:Array\(String\)\} AND event_type = 1\)/,
    );
  });
});

describe("event filter on a share link", () => {
  it("cannot single out 404s or form submits, whatever the operator", async () => {
    const { ch, calls } = fakeClickhouse();

    for (const op of ["is", "isNot", "contains", "notContains"] as const) {
      const filters = { event: { op, values: ["form_submit"] } };

      await getOverview(ch, { ...range, filters, shared: true });
      await getOverview(ch, { ...range, filters });
    }

    const custom = "if(event_type IN (7, 8), '', event_name)";

    expect(calls.map(({ query }) => query.includes(custom))).toEqual(
      ["is", "isNot", "contains", "notContains"].flatMap(() => [true, false]),
    );
  });
});

describe("getJsErrors", () => {
  it("filters each row on its own, since rows carry no visit", async () => {
    const { ch, calls } = fakeClickhouse();

    await getJsErrors(ch, {
      ...range,
      filters: {
        browser: { op: "isNot", values: ["Safari"] },
        path: is("/checkout"),
      },
    });

    const { query = "", query_params: params } = calls[0] ?? {};

    expect(query).toContain("browser NOT IN {f1:Array(String)}");
    expect(query).toContain("url_path IN {f2:Array(String)}");
    expect(query).not.toContain("visit_id");
    expect(params).toEqual({ ...range, f1: ["Safari"], f2: ["/checkout"] });
  });

  it("reports nothing under a filter it cannot apply", async () => {
    const { ch, calls } = fakeClickhouse();

    expect(
      await getJsErrors(ch, {
        ...range,
        filters: { referrer: is("google.com") },
      }),
    ).toEqual({ errors: [], unsupportedFilter: true });
    expect(calls).toHaveLength(0);
  });
});
