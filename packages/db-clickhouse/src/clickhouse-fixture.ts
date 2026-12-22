import { randomUUID } from "node:crypto";
import { EventType } from "@beacon/shared";
import { createClickhouse } from "./client";

/** A migrated throwaway ClickHouse. Tests write to it, so it is never the app's CLICKHOUSE_URL. */
export const testUrl = process.env.CLICKHOUSE_TEST_URL;

/** A website of its own in the test ClickHouse. */
export function testSite() {
  const ch = createClickhouse({
    url: testUrl ?? "",
    username: process.env.CLICKHOUSE_USER ?? "beacon",
    password: process.env.CLICKHOUSE_PASSWORD ?? "beacon",
  });
  const websiteId = randomUUID();
  const written = new Set<string>([websiteId]);

  return {
    ch,
    websiteId,
    /** Adds events; `visit` is any label, and the type is a pageview unless given. */
    insert: (events: ({ visit: string; at: string } & Event)[]) => {
      for (const { website_id } of events) {
        written.add(website_id ?? websiteId);
      }

      return ch.insert({
        table: "analytics.events",
        format: "JSONEachRow",
        values: events.map(({ visit, at, ...event }) => ({
          website_id: websiteId,
          visitor_id: visit.padEnd(32, "0"),
          visit_id: visit.padEnd(32, "0"),
          created_at: at.replace("T", " ").replace("Z", ""),
          event_type: EventType.Pageview,
          ...event,
        })),
      });
    },
    close: async () => {
      await ch.command({
        query:
          "DELETE FROM analytics.events WHERE website_id IN {written:Array(UUID)}",
        query_params: { written: [...written] },
      });
      await ch.close();
    },
  };
}

interface Event {
  website_id?: string;
  event_type?: number;
  event_name?: string;
  url_path?: string;
  referrer_domain?: string;
  distinct_id?: string;
}
