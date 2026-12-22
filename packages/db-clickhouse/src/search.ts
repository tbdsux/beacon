import type { ClickHouseClient } from "@clickhouse/client";
import { rows, type Params } from "./analytics";
import type { DaySpan } from "./imported";

/** See 0014_search_stats.sql. `total` is written last, so a day that has one is complete. */
export type SearchReport = "total" | "query" | "page" | "pair";

export interface SearchStatsRow {
  website_id: string;
  link_id: string;
  date: string;
  report: SearchReport;
  query: string;
  page: string;
  clicks: number;
  impressions: number;
  position: number;
  synced_at: Date;
}

/** Google's days `from` to `to`, both included. */
export interface SearchQuery extends DaySpan {
  websiteId: string;
  linkId: string;
}

const RANGE =
  "website_id = {websiteId:UUID} AND link_id = {linkId:UUID} AND date BETWEEN {from:Date} AND {to:Date}";

// A position is an average over the row's impressions, so rows combine by that weight.
const METRICS = `sum(clicks) AS clicks, sum(impressions) AS impressions,
            if(impressions = 0, 0, clicks / impressions) AS ctr,
            if(impressions = 0, 0, sum(t.position * t.impressions) / impressions) AS position`;

export interface SearchMetrics {
  clicks: number;
  impressions: number;
  /** 0 to 1. */
  ctr: number;
  position: number;
}

export interface SearchTotals extends SearchMetrics {
  /** Clicks from queries Google names; the rest came from rare queries it withholds. */
  namedClicks: number;
}

const params = (q: SearchQuery): Params => ({
  websiteId: q.websiteId,
  linkId: q.linkId,
  from: q.from,
  to: q.to,
});

export async function getSearchTotals(
  ch: ClickHouseClient,
  q: SearchQuery,
): Promise<SearchTotals> {
  const [[totals], [named]] = await Promise.all([
    rows<SearchMetrics>(
      ch,
      `SELECT ${METRICS} FROM analytics.search_stats AS t FINAL WHERE ${RANGE} AND report = 'total'`,
      params(q),
    ),
    rows<{ clicks: number }>(
      ch,
      `SELECT sum(clicks) AS clicks FROM analytics.search_stats FINAL WHERE ${RANGE} AND report = 'query'`,
      params(q),
    ),
  ]);

  return {
    ...(totals ?? { clicks: 0, impressions: 0, ctr: 0, position: 0 }),
    namedClicks: named?.clicks ?? 0,
  };
}

export interface SearchRow extends SearchMetrics {
  value: string;
}

/** Top queries or pages; `within` narrows them to one page (for queries) or one query (for pages). */
export function getSearchRows(
  ch: ClickHouseClient,
  q: SearchQuery & { by: "query" | "page"; within?: string; limit: number },
): Promise<SearchRow[]> {
  const other = q.by === "query" ? "page" : "query";
  const within =
    q.within === undefined ? "" : ` AND ${other} = {within:String}`;

  return rows<SearchRow>(
    ch,
    `SELECT ${q.by} AS value, ${METRICS}
     FROM analytics.search_stats AS t FINAL
     WHERE ${RANGE} AND report = {report:String}${within}
     GROUP BY value ORDER BY clicks DESC, impressions DESC, value LIMIT {limit:UInt32}`,
    {
      ...params(q),
      report: q.within === undefined ? q.by : "pair",
      limit: q.limit,
      ...(q.within === undefined ? {} : { within: q.within }),
    },
  );
}

/** Days already stored for a property; `complete` is false for one whose sync was cut short. */
export function getSearchDays(
  ch: ClickHouseClient,
  q: Pick<SearchQuery, "websiteId" | "linkId">,
): Promise<{ date: string; complete: boolean }[]> {
  return rows(
    ch,
    `SELECT toString(date) AS date, max(report = 'total') = 1 AS complete
     FROM analytics.search_stats
     WHERE website_id = {websiteId:UUID} AND link_id = {linkId:UUID}
     GROUP BY date`,
    { websiteId: q.websiteId, linkId: q.linkId },
  );
}
