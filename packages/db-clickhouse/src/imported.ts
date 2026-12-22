import type { MetricType } from "@beacon/shared";
import type { ClickHouseClient } from "@clickhouse/client";
import {
  rows,
  type Granularity,
  type MetricRow,
  type Overview,
  type Params,
  type TimeseriesPoint,
} from "./analytics";

/** One day of one breakdown value; dimension "" holds the day's totals (see 0013_imported_stats.sql). */
export interface ImportedRow {
  date: string;
  dimension: MetricType | "";
  value: string;
  visitors: number;
  count: number;
  visits?: number;
  bounces?: number;
  duration?: number;
}

/** Days `from` to `to` (`YYYY-MM-DD`, both included). */
export interface DaySpan {
  from: string;
  to: string;
}

export interface ImportedSpan extends DaySpan {
  importId: string;
}

export function addDays(day: string, n: number): string {
  return new Date(Date.parse(day) + n * 86_400_000).toISOString().slice(0, 10);
}

/** `at` as a calendar day in `timeZone`. The sv-SE locale writes dates as YYYY-MM-DD. */
export const dayIn = (timeZone: string, at: number | Date): string =>
  new Intl.DateTimeFormat("sv-SE", { timeZone }).format(at);

/** The calendar days that lie completely inside [from, to); empty (from > to) when none does. */
export function wholeDays(from: Date, to: Date, timeZone: string): DaySpan {
  return {
    from: addDays(dayIn(timeZone, from.getTime() - 1), 1),
    to: addDays(dayIn(timeZone, to), -1),
  };
}

/**
 * Splits `range` between imports so that each day is read from one of them only: the first in
 * `imports` that covers it (callers pass the newest first).
 */
export function pickSpans(
  imports: ImportedSpan[],
  range: DaySpan,
): ImportedSpan[] {
  const picked: ImportedSpan[] = [];
  let free: DaySpan[] = range.from <= range.to ? [range] : [];

  for (const { importId, from, to } of imports) {
    free = free.flatMap((gap) => {
      const start = from > gap.from ? from : gap.from;
      const end = to < gap.to ? to : gap.to;

      if (start > end) {
        return [gap];
      }

      picked.push({ importId, from: start, to: end });

      return [
        { from: gap.from, to: addDays(start, -1) },
        { from: addDays(end, 1), to: gap.to },
      ].filter((rest) => rest.from <= rest.to);
    });
  }

  return picked;
}

export interface ImportedQuery {
  websiteId: string;
  spans: ImportedSpan[];
}

function whereImported(
  q: ImportedQuery,
  dimension: string,
): { sql: string; params: Params } {
  const params: Params = { websiteId: q.websiteId, dimension };
  const spans = q.spans.map((span, i) => {
    params[`import${i}`] = span.importId;
    params[`from${i}`] = span.from;
    params[`to${i}`] = span.to;

    return `(import_id = {import${i}:UUID} AND date BETWEEN {from${i}:Date} AND {to${i}:Date})`;
  });

  return {
    sql: `website_id = {websiteId:UUID} AND dimension = {dimension:String} AND (${spans.join(" OR ") || "0"})`,
    params,
  };
}

/** The site-local day of the website's first event, or null when it has none. */
export async function getFirstDay(
  ch: ClickHouseClient,
  websiteId: string,
  timeZone: string,
): Promise<string | null> {
  // The rollup finds the hour without reading the site's events; the event itself settles the
  // day, which can start inside that hour where the UTC offset is not whole hours.
  const [row] = await rows<{ events: number; day: string }>(
    ch,
    `WITH (SELECT min(bucket_hour) FROM analytics.hourly_stats WHERE website_id = {websiteId:UUID}) AS first_hour
     SELECT count() AS events, toString(toDate(min(created_at), {tz:String})) AS day
     FROM analytics.events
     WHERE website_id = {websiteId:UUID}
       AND created_at >= first_hour AND created_at < first_hour + INTERVAL 1 HOUR`,
    { websiteId, tz: timeZone },
  );

  return row && row.events > 0 ? row.day : null;
}

export interface ImportedTotals {
  pageviews: number;
  visitors: number;
  visits: number;
  bounces: number;
  duration: number;
}

export async function getImportedTotals(
  ch: ClickHouseClient,
  q: ImportedQuery,
): Promise<ImportedTotals> {
  const w = whereImported(q, "");
  const [row] = await rows<ImportedTotals>(
    ch,
    `SELECT sum(count) AS pageviews, sum(visitors) AS visitors, sum(visits) AS visits,
            sum(bounces) AS bounces, sum(duration) AS duration
     FROM analytics.imported_stats WHERE ${w.sql}`,
    w.params,
  );

  return (
    row ?? { pageviews: 0, visitors: 0, visits: 0, bounces: 0, duration: 0 }
  );
}

/** Keys match getTimeseries' day and month buckets. Imported days have no hours. */
export function getImportedTimeseries(
  ch: ClickHouseClient,
  q: ImportedQuery & { granularity: Exclude<Granularity, "hour"> },
): Promise<TimeseriesPoint[]> {
  const w = whereImported(q, "");
  const bucket = q.granularity === "month" ? "toStartOfMonth(date)" : "date";

  return rows<TimeseriesPoint>(
    ch,
    `SELECT concat(toString(${bucket}), 'T00:00:00') AS t, sum(count) AS pageviews, sum(visitors) AS visitors
     FROM analytics.imported_stats WHERE ${w.sql} GROUP BY t`,
    w.params,
  );
}

/** Entry and exit pages rank by visits, everything else by visitors, like getMetric. */
const byCount = (type: MetricType) => type === "entry" || type === "exit";

export function getImportedMetric(
  ch: ClickHouseClient,
  q: ImportedQuery & { type: MetricType; limit: number },
): Promise<MetricRow[]> {
  const w = whereImported(q, q.type);

  return rows<MetricRow>(
    ch,
    `SELECT value, sum(visitors) AS visitors, sum(count) AS count
     FROM (SELECT value, visitors, count FROM analytics.imported_stats WHERE ${w.sql})
     GROUP BY value ORDER BY ${byCount(q.type) ? "count" : "visitors"} DESC LIMIT {limit:UInt32}`,
    { ...w.params, limit: q.limit },
  );
}

/** Adds imported totals to Beacon's. Rates are weighted by visits; other fields are Beacon's own. */
export function mergeOverview<T extends Overview>(
  own: T,
  imported: ImportedTotals,
): T {
  const visits = own.visits + imported.visits;

  return {
    ...own,
    pageviews: own.pageviews + imported.pageviews,
    visitors: own.visitors + imported.visitors,
    visits,
    bounceRate:
      visits === 0
        ? 0
        : (own.bounceRate * own.visits + imported.bounces) / visits,
    avgDuration:
      visits === 0
        ? 0
        : (own.avgDuration * own.visits + imported.duration) / visits,
  };
}

/** Null stays null: the bucket has not started yet. */
const plus = (own: number | null, extra: number | null) =>
  own === null ? null : own + (extra ?? 0);

export function mergeTimeseries<T extends TimeseriesPoint>(
  own: T[],
  imported: TimeseriesPoint[],
): T[] {
  const byTime = new Map(imported.map((p) => [p.t, p]));

  return own.map((point) => {
    const extra = byTime.get(point.t);

    return extra
      ? {
          ...point,
          pageviews: plus(point.pageviews, extra.pageviews),
          visitors: plus(point.visitors, extra.visitors),
        }
      : point;
  });
}

export function mergeMetric<T extends MetricRow>(
  own: T[],
  imported: MetricRow[],
  type: MetricType,
  limit: number,
): (T | MetricRow)[] {
  const merged = new Map<string, T | MetricRow>(own.map((r) => [r.value, r]));

  for (const row of imported) {
    const mine = merged.get(row.value);

    merged.set(
      row.value,
      mine
        ? {
            ...mine,
            visitors: mine.visitors + row.visitors,
            count: mine.count + row.count,
          }
        : row,
    );
  }

  return [...merged.values()]
    .toSorted((a, b) =>
      byCount(type)
        ? b.count - a.count
        : b.visitors - a.visitors || b.count - a.count,
    )
    .slice(0, limit);
}
