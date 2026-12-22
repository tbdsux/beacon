import { EventType } from "@beacon/shared";
import type { ClickHouseClient } from "@clickhouse/client";
import { type RangeQuery, rows, where } from "./analytics";

export interface PageEngagement {
  path: string;
  pageviews: number;
  /** Average seconds a pageview was visible and in use; null when none reported it. */
  avgTime: number | null;
  /** Average share of the page's height that was seen, in percent; null when none reported it. */
  avgScroll: number | null;
}

/** Time and scroll depth per page, most viewed first. */
export async function getPageEngagement(
  ch: ClickHouseClient,
  q: RangeQuery & { limit: number },
): Promise<PageEngagement[]> {
  const w = where(q);
  const pageview = `event_type = ${EventType.Pageview}`;
  // Engagement rows have no title, referrer or event name to filter on: they follow the pageviews
  // that match, by visit and path.
  const scope = w.filter
    ? `((${pageview} AND ${w.filter}) OR (event_type = ${EventType.Engagement} AND (visit_id, url_path) IN
         (SELECT visit_id, url_path FROM analytics.events WHERE ${w.sql} AND ${pageview})))`
    : `event_type IN (${EventType.Pageview}, ${EventType.Engagement})`;

  // Averages are per pageview that reported, so older pageviews and SDKs do not pull them to 0.
  return rows<PageEngagement>(
    ch,
    `SELECT url_path AS path, countIf(${pageview}) AS pageviews,
            if(sum(engaged_views) = 0, NULL, sum(engaged_ms) / sum(engaged_views) / 1000) AS avgTime,
            if(sum(engaged_views) = 0, NULL, least(sum(scroll_depth) / sum(engaged_views), 100)) AS avgScroll
     FROM analytics.events
     WHERE ${w.range} AND ${scope} AND path != ''
     GROUP BY path HAVING pageviews > 0
     ORDER BY pageviews DESC, path LIMIT {limit:UInt32}`,
    { ...w.params, limit: q.limit },
  );
}
