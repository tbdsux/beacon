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
