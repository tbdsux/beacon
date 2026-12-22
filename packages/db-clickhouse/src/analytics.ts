import {
  EventType,
  PROP_FILTER_PREFIX,
  VITALS_FILTERS,
  type Filter,
  type FilterKey,
  type Filters,
  type MetricType,
} from "@beacon/shared";
import type { ClickHouseClient } from "@clickhouse/client";

export interface RangeQuery {
  websiteId: string;
  from: Date;
  to: Date;
  filters?: Filters;
  /** A share link asks: an event filter must not single out 404s and form submits, which it hides. */
  shared?: boolean;
}

export type Params = Record<string, unknown>;

/**
 * Engagement rows only add time and scroll depth to a pageview, and can arrive hours after it. Any
 * query that counts visits, visitors or events without naming an event type must leave them out.
 */
export const NOT_ENGAGEMENT = `event_type != ${EventType.Engagement}`;

// Source as GA4 reads it: the UTM source when the link is tagged, else the referring domain.
const SOURCE = "lower(if(utm_source = '', referrer_domain, utm_source))";
const MEDIUM = "lower(utm_medium)";
const SEARCH_RE =
  "(^|[.])(google|bing|duckduckgo|yahoo|yandex|baidu|ecosia|qwant|startpage|naver|seznam|kagi)([.]|$)|^search[.]brave[.]com$";
const SOCIAL_RE =
  "(^|[.])(facebook|fb|instagram|twitter|linkedin|lnkd|reddit|pinterest|tiktok|snapchat|threads|bsky|ycombinator|discord|telegram|whatsapp|vk|weibo|quora|tumblr|mastodon|medium)([.]|$)|^(t[.]co|t[.]me|x[.]com|x)$";
const VIDEO_RE = "(^|[.])(youtube|youtu|vimeo|twitch|dailymotion)([.]|$)";
const PAID = `match(${MEDIUM}, '^(.*cp.*|ppc|retargeting|paid.*)$')`;
const EMAIL_RE = "^(e[-_ ]?mail|newsletter)$";

/**
 * A pageview's marketing channel, after GA4's default channel group (shopping, audio, SMS and push
 * left out). Only a visit's first pageview carries its referrer and UTM tags, so read it there.
 */
export const CHANNEL = `multiIf(
  match(url_query, '(^|&)(gclid|gbraid|wbraid|msclkid)=') OR (${PAID} AND match(${SOURCE}, '${SEARCH_RE}')), 'Paid search',
  ${PAID} AND match(${SOURCE}, '${SOCIAL_RE}'), 'Paid social',
  ${PAID} AND match(${SOURCE}, '${VIDEO_RE}'), 'Paid video',
  ${MEDIUM} IN ('display', 'banner', 'expandable', 'interstitial', 'cpm'), 'Display',
  ${PAID}, 'Paid other',
  match(${SOURCE}, '${EMAIL_RE}') OR match(${MEDIUM}, '${EMAIL_RE}') OR match(referrer_domain, '^(mail|webmail|outlook)[.]'), 'Email',
  ${MEDIUM} = 'affiliate', 'Affiliates',
  match(${SOURCE}, '${SOCIAL_RE}') OR ${MEDIUM} IN ('social', 'social-network', 'social-media', 'sm', 'social network', 'social media'), 'Organic social',
  match(${SOURCE}, '${VIDEO_RE}') OR ${MEDIUM} = 'video', 'Organic video',
  match(${SOURCE}, '${SEARCH_RE}') OR ${MEDIUM} = 'organic', 'Organic search',
  referrer_domain = '' AND utm_source = '' AND utm_medium = '', 'Direct',
  referrer_domain != '', 'Referral',
  'Other')`;

const REFERRER_URL =
  "if(referrer_domain = '', '', concat(referrer_domain, referrer_path))";
const BROWSER_VERSION =
  "if(browser_version = '', '', concat(browser, ' ', browser_version))";
const OS_VERSION = "if(os_version = '', '', concat(os, ' ', os_version))";

export const FILTER_COLUMNS: Record<FilterKey, string> = {
  path: "url_path",
  hostname: "hostname",
  title: "page_title",
  channel: CHANNEL,
  referrer: "referrer_domain",
  referrerUrl: REFERRER_URL,
  utmSource: "utm_source",
  utmMedium: "utm_medium",
  utmCampaign: "utm_campaign",
  utmTerm: "utm_term",
  utmContent: "utm_content",
  browser: "browser",
  browserVersion: BROWSER_VERSION,
  os: "os",
  osVersion: OS_VERSION,
  device: "device_type",
  screen: "screen",
  country: "toStringCutToZero(country)",
  region: "region",
  city: "city",
  language: "language",
  event: "event_name",
};

const SHARED_EVENT = `if(event_type IN (${EventType.NotFound}, ${EventType.FormSubmit}), '', event_name)`;

const POSITIVE = { isNot: "is", notContains: "contains" } as const;

export function condition(
  expr: string,
  op: Filter["op"],
  param: string,
): string {
  const values = `{${param}:Array(String)}`;

  switch (op) {
    case "is":
      return `${expr} IN ${values}`;
    case "isNot":
      return `${expr} NOT IN ${values}`;
    case "contains":
      return `multiSearchAnyCaseInsensitiveUTF8(${expr}, ${values})`;
    case "notContains":
      return `NOT multiSearchAnyCaseInsensitiveUTF8(${expr}, ${values})`;
  }
}

interface Condition {
  sql: string;
  /** Set when each event matches on its own; the other conditions pick whole visits. */
  field?: string;
}

/**
 * `WHERE` clause for website + time range + filters (`sql`), also split into `range` and `filter`
 * (empty when unfiltered). Values and property names are always bound parameters.
 * `visits` is the range widened to whole UTC hours. Ingest starts a new visit id every UTC hour, so
 * it holds all events of each visit that an edge inside an hour (midnight in Kolkata) would cut.
 * `perRow` matches negated filters on each row, for web_vitals: its rows belong to no visit.
 */
export function where(
  q: RangeQuery,
  perRow = false,
): {
  sql: string;
  range: string;
  visits: string;
  filter: string;
  conditions: Condition[];
  params: Params;
} {
  const params: Params = { websiteId: q.websiteId, from: q.from, to: q.to };
  const range =
    "website_id = {websiteId:UUID} AND created_at >= {from:DateTime64(3, 'UTC')} AND created_at < {to:DateTime64(3, 'UTC')}";
  const visits =
    "website_id = {websiteId:UUID} AND created_at >= toStartOfHour({from:DateTime64(3, 'UTC')}) AND toStartOfHour(created_at) < {to:DateTime64(3, 'UTC')}";
  const conditions: Condition[] = [];

  for (const [key, match] of Object.entries(q.filters ?? {})) {
    const i = conditions.length;
    let column: string;

    if (!match) {
      continue;
    } else if (key.startsWith(PROP_FILTER_PREFIX)) {
      column = `event_props[{fk${i}:String}]`;
      params[`fk${i}`] = key.slice(PROP_FILTER_PREFIX.length);
    } else if (Object.hasOwn(FILTER_COLUMNS, key)) {
      column =
        q.shared && key === "event"
          ? SHARED_EVENT
          : FILTER_COLUMNS[key as FilterKey];
    } else {
      continue;
    }

    params[`f${i}`] = match.values;

    if (key === "channel") {
      // The channel belongs to the whole visit, not to the pageview that carries it.
      conditions.push({
        sql: `visit_id IN (SELECT visit_id FROM analytics.events WHERE ${visits} AND event_type = ${EventType.Pageview} GROUP BY visit_id HAVING ${condition(`argMin(${column}, created_at)`, match.op, `f${i}`)})`,
      });
    } else if (
      !perRow &&
      (match.op === "isNot" || match.op === "notContains")
    ) {
      // Per event, "is not" would keep almost every visit: its other pageviews lack the property,
      // and only its first carries a referrer. So a negated filter drops visits with any match.
      conditions.push({
        sql: `visit_id NOT IN (SELECT visit_id FROM analytics.events WHERE ${visits} AND ${condition(column, POSITIVE[match.op], `f${i}`)})`,
      });
    } else {
      conditions.push({
        sql: condition(column, match.op, `f${i}`),
        field: key,
      });
    }
  }

  const filter = conditions.map((c) => c.sql).join(" AND ");

  return {
    sql: filter ? `${range} AND ${filter}` : range,
    range,
    visits,
    filter,
    conditions,
    params,
  };
}

// Above 256 MB a GROUP BY spills to disk instead of failing on a small server.
export const SPILL = "SETTINGS max_bytes_before_external_group_by = 268435456";

export async function rows<T>(
  ch: ClickHouseClient,
  query: string,
  params: Params,
): Promise<T[]> {
  const result = await ch.query({
    query,
    query_params: params,
    format: "JSONEachRow",
  });

  return result.json<T>();
}

export interface Overview {
  pageviews: number;
  visitors: number;
  visits: number;
  bounceRate: number;
  avgDuration: number;
}

export async function getOverview(
  ch: ClickHouseClient,
  q: RangeQuery,
): Promise<Overview> {
  const w = where(q);
  // Range and filters pick the visits with a matching event; bounce and duration still see the
  // whole visit. Pageviews count matching ones only, like the timeseries.
  // Visits recorded before engagement was, or by an older SDK, last from their first event to the last.
  const [row] = await rows<Overview>(
    ch,
    `SELECT
        sum(matched_pv) AS pageviews,
        uniq(visitor_id) AS visitors,
        count() AS visits,
        if(countIf(pv > 0) = 0, 0, countIf(pv = 1) / countIf(pv > 0)) AS bounceRate,
        if(count() = 0, 0, avg(duration)) AS avgDuration
      FROM (
        SELECT visit_id, any(visitor_id) AS visitor_id,
               countIf(event_type = ${EventType.Pageview}) AS pv,
               countIf(event_type = ${EventType.Pageview} AND ${w.sql}) AS matched_pv,
               if(countIf(event_type = ${EventType.Engagement}) = 0,
                  toFloat64(dateDiff('second', min(created_at), max(created_at))),
                  sum(engaged_ms) / 1000) AS duration
        FROM analytics.events WHERE ${w.visits} GROUP BY visit_id
        HAVING countIf(${NOT_ENGAGEMENT} AND ${w.sql}) > 0
      )`,
    w.params,
  );

  return (
    row ?? {
      pageviews: 0,
      visitors: 0,
      visits: 0,
      bounceRate: 0,
      avgDuration: 0,
    }
  );
}

export type Granularity = "hour" | "day" | "month";

const BUCKETS: Record<Granularity, { fn: string; step: string }> = {
  hour: { fn: "toStartOfHour", step: "toIntervalHour(1)" },
  day: { fn: "toStartOfDay", step: "toIntervalDay(1)" },
  month: { fn: "toStartOfMonth", step: "toIntervalMonth(1)" },
};

const HOUR_MS = 3_600_000;
const DAY_MS = 86_400_000;

/** True when the zone's UTC offset is whole hours throughout [from, to], so UTC hourly rollups align with local buckets. */
export function isWholeHourOffset(
  timeZone: string,
  from: Date,
  to: Date,
): boolean {
  let format: Intl.DateTimeFormat;

  try {
    format = new Intl.DateTimeFormat("en-US", {
      timeZone,
      timeZoneName: "longOffset",
    });
  } catch {
    // Unknown to this runtime's ICU: use raw events and let ClickHouse resolve the zone.
    return false;
  }

  const minutes = (at: Date) =>
    /:(\d\d)$/.exec(
      format.formatToParts(at).find((p) => p.type === "timeZoneName")?.value ??
        "",
    )?.[1] ?? "00";

  // Daily samples: offsets change months apart, never for less than a day.
  for (let t = from.getTime(); t < to.getTime(); t += DAY_MS) {
    if (minutes(new Date(t)) !== "00") {
      return false;
    }
  }

  return minutes(to) === "00";
}

/** The counts are null for a bucket that starts in the future. */
export interface TimeseriesPoint {
  t: string;
  pageviews: number | null;
  visitors: number | null;
}

/** Local-time buckets with gaps filled. Unfiltered queries read the `hourly_stats` rollup. */
export async function getTimeseries(
  ch: ClickHouseClient,
  q: RangeQuery & { timeZone: string; granularity: Granularity },
): Promise<TimeseriesPoint[]> {
  const { fn, step } = BUCKETS[q.granularity];
  const w = where(q);
  const params = { ...w.params, tz: q.timeZone };
  // Site-local wall-clock time held in a UTC DateTime: buckets and fill steps then skip DST, so a
  // repeated fall-back hour is one bucket instead of two equal `t` keys.
  const local = (col: string) =>
    `toDateTime(toUnixTimestamp(${col}) + timeZoneOffset(toTimeZone(${col}, {tz:String})), 'UTC')`;
  // toStartOfMonth returns Date; wrapping keeps every bucket a DateTime.
  const bucket = (col: string) => `toDateTime(${fn}(${local(col)}), 'UTC')`;
  const fill = `ORDER BY bucket WITH FILL FROM ${bucket("{from:DateTime64(3, 'UTC')}")} TO ${local("{to:DateTime64(3, 'UTC')}")} STEP ${step}`;
  // Rollup rows are whole UTC hours, so the bounds must be too or edge hours over-count.
  const useRollup =
    w.filter === "" &&
    q.from.getTime() % HOUR_MS === 0 &&
    q.to.getTime() % HOUR_MS === 0 &&
    isWholeHourOffset(q.timeZone, q.from, q.to);
  const source = useRollup
    ? `SELECT ${bucket("bucket_hour")} AS bucket,
              sumIf(events, event_type = ${EventType.Pageview}) AS pageviews,
              uniqMerge(visitors) AS visitors
       FROM analytics.hourly_stats
       WHERE website_id = {websiteId:UUID}
         AND bucket_hour >= toStartOfHour({from:DateTime64(3, 'UTC')}) AND bucket_hour < {to:DateTime64(3, 'UTC')}
       GROUP BY bucket`
    : `SELECT ${bucket("created_at")} AS bucket,
              countIf(event_type = ${EventType.Pageview}) AS pageviews,
              uniq(visitor_id) AS visitors
       FROM analytics.events WHERE ${w.sql} AND ${NOT_ENGAGEMENT} GROUP BY bucket`;

  const future = `bucket > ${local("now()")}`;

  return rows<TimeseriesPoint>(
    ch,
    `SELECT formatDateTime(bucket, '%Y-%m-%dT%H:%i:%S') AS t,
            if(${future}, NULL, pageviews) AS pageviews, if(${future}, NULL, visitors) AS visitors
     FROM (${source} ${fill})`,
    params,
  );
}

export interface MetricRow {
  value: string;
  visitors: number;
  count: number;
  /** With a goal: the row's visitors who completed it anywhere in the range, and their share. */
  conversions?: number;
  conversionRate?: number;
}

const SIMPLE_METRICS: Partial<
  Record<MetricType, { column: string; type?: number }>
> = {
  pages: { column: "url_path", type: EventType.Pageview },
  titles: { column: "page_title", type: EventType.Pageview },
  hostnames: { column: "hostname", type: EventType.Pageview },
  referrers: { column: "referrer_domain", type: EventType.Pageview },
  referrerUrls: { column: REFERRER_URL, type: EventType.Pageview },
  utmSource: { column: "utm_source", type: EventType.Pageview },
  utmMedium: { column: "utm_medium", type: EventType.Pageview },
  utmCampaign: { column: "utm_campaign", type: EventType.Pageview },
  utmTerm: { column: "utm_term", type: EventType.Pageview },
  utmContent: { column: "utm_content", type: EventType.Pageview },
  browsers: { column: "browser" },
  browserVersions: { column: BROWSER_VERSION },
  os: { column: "os" },
  osVersions: { column: OS_VERSION },
  devices: { column: "device_type" },
  screens: { column: "screen" },
  countries: { column: "toStringCutToZero(country)" },
  regions: { column: "region" },
  cities: { column: "city" },
  languages: { column: "language" },
  events: { column: "event_name", type: EventType.Custom },
  outbound: { column: "event_props['url']", type: EventType.OutboundClick },
  downloads: { column: "event_props['url']", type: EventType.FileDownload },
  notFound: { column: "url_path", type: EventType.NotFound },
  forms: { column: "event_props['form']", type: EventType.FormSubmit },
};

/** Breakdown table rows: `count` is pageviews, events or visits depending on the metric. */
export async function getMetric(
  ch: ClickHouseClient,
  q: RangeQuery & {
    type: MetricType;
    limit: number;
    goal?: FunnelStepInput | undefined;
  },
): Promise<MetricRow[]> {
  const w = where(q);
  const params: Params = { ...w.params, limit: q.limit };
  // The goal is matched per visitor: its own event rarely carries the row's referrer or UTM tags.
  const goal = q.goal
    ? `, uniqIf(visitor_id, visitor_id IN (SELECT visitor_id FROM analytics.events WHERE ${w.range} AND ${stepCondition(q.goal, "goal", params)})) AS conversions,
         ${conversionRate("conversions", "visitors")} AS conversionRate`
    : "";

  if (q.type === "entry" || q.type === "exit") {
    // Like getOverview: range and filters pick the visits, and each visit's first or last page counts.
    const pick = q.type === "entry" ? "argMinIf" : "argMaxIf";

    return rows<MetricRow>(
      ch,
      `SELECT path AS value, uniq(visitor_id) AS visitors, count() AS count${goal}
       FROM (
         SELECT visit_id, any(visitor_id) AS visitor_id,
                ${pick}(url_path, created_at, event_type = ${EventType.Pageview}) AS path
         FROM analytics.events WHERE ${w.visits}
         GROUP BY visit_id HAVING countIf(${NOT_ENGAGEMENT} AND ${w.sql}) > 0
       )
       WHERE path != ''
       GROUP BY value ORDER BY count DESC LIMIT {limit:UInt32}`,
      params,
    );
  }

  if (q.type === "channels") {
    // Like getOverview: range and filters pick the visits, and each visit's channel is its first
    // pageview's.
    return rows<MetricRow>(
      ch,
      `SELECT channel AS value, uniq(visitor_id) AS visitors, count() AS count${goal}
       FROM (
         SELECT visit_id, any(visitor_id) AS visitor_id,
                argMinIf(${CHANNEL}, created_at, event_type = ${EventType.Pageview}) AS channel
         FROM analytics.events WHERE ${w.visits}
         GROUP BY visit_id HAVING countIf(event_type = ${EventType.Pageview}) > 0 AND countIf(${NOT_ENGAGEMENT} AND ${w.sql}) > 0
       )
       GROUP BY value ORDER BY visitors DESC, count DESC LIMIT {limit:UInt32}`,
      params,
    );
  }

  const metric = SIMPLE_METRICS[q.type];

  if (!metric) {
    return [];
  }

  const typeFilter =
    metric.type === undefined ? NOT_ENGAGEMENT : `event_type = ${metric.type}`;
  // Only custom events carry an event name and any property. Clicks and downloads carry just the
  // property their breakdown shows, and pageviews none.
  const cannotMatch = ({ field }: Condition) =>
    metric.type !== undefined &&
    metric.type !== EventType.Custom &&
    field !== undefined &&
    (field === "event" || field.startsWith(PROP_FILTER_PREFIX)) &&
    metric.column !==
      `event_props['${field.slice(PROP_FILTER_PREFIX.length)}']`;
  // Filters that this breakdown's events cannot match pick the visits, like in getOverview.
  const matched = w.conditions.some(cannotMatch)
    ? [
        w.range,
        ...w.conditions.filter((c) => !cannotMatch(c)).map((c) => c.sql),
        `visit_id IN (SELECT visit_id FROM analytics.events WHERE ${w.sql} AND ${NOT_ENGAGEMENT})`,
      ].join(" AND ")
    : w.sql;

  return rows<MetricRow>(
    ch,
    `SELECT ${metric.column} AS value, uniq(visitor_id) AS visitors, count() AS count${goal}
     FROM analytics.events
     WHERE ${matched} AND ${typeFilter} AND value != ''
     GROUP BY value ORDER BY visitors DESC, count DESC LIMIT {limit:UInt32}`,
    params,
  );
}

export interface EventPropertyRow {
  key: string;
  value: string;
  count: number;
}

export async function getEventProperties(
  ch: ClickHouseClient,
  q: RangeQuery & { eventName: string },
): Promise<EventPropertyRow[]> {
  const w = where(q);

  return rows<EventPropertyRow>(
    ch,
    `SELECT key, value, count() AS count
     FROM analytics.events
     ARRAY JOIN mapKeys(event_props) AS key, mapValues(event_props) AS value
     WHERE ${w.sql} AND event_type = ${EventType.Custom} AND event_name = {eventName:String}
     GROUP BY key, value ORDER BY count DESC LIMIT 100`,
    { ...w.params, eventName: q.eventName },
  );
}

export interface LiveEvent {
  createdAt: string;
  eventType: number;
  eventName: string;
  urlPath: string;
  referrer: string;
  country: string;
  browser: string;
  os: string;
  device: string;
  visitor: string;
}

export async function getLiveEvents(
  ch: ClickHouseClient,
  websiteId: string,
  limit = 50,
): Promise<LiveEvent[]> {
  return rows<LiveEvent>(
    ch,
    `SELECT formatDateTime(created_at, '%Y-%m-%dT%H:%i:%S.%fZ', 'UTC') AS createdAt,
            event_type AS eventType, event_name AS eventName, url_path AS urlPath,
            referrer_domain AS referrer, toStringCutToZero(country) AS country, browser, os,
            device_type AS device, substring(visitor_id, 1, 8) AS visitor
     FROM analytics.events
     WHERE website_id = {websiteId:UUID} AND created_at >= now() - INTERVAL 1 DAY
       AND ${NOT_ENGAGEMENT}
     ORDER BY created_at DESC LIMIT {limit:UInt32}`,
    { websiteId, limit },
  );
}

export async function getRealtime(ch: ClickHouseClient, websiteId: string) {
  const [counts] = await rows<{ visitors: number; pageviews: number }>(
    ch,
    `SELECT uniq(visitor_id) AS visitors, countIf(event_type = ${EventType.Pageview}) AS pageviews
     FROM analytics.events
     WHERE website_id = {websiteId:UUID} AND created_at >= now() - INTERVAL 5 MINUTE
       AND ${NOT_ENGAGEMENT}`,
    { websiteId },
  );
  const pages = await rows<{ value: string; visitors: number }>(
    ch,
    `SELECT url_path AS value, uniq(visitor_id) AS visitors
     FROM analytics.events
     WHERE website_id = {websiteId:UUID} AND created_at >= now() - INTERVAL 5 MINUTE
       AND event_type = ${EventType.Pageview}
     GROUP BY value ORDER BY visitors DESC LIMIT 10`,
    { websiteId },
  );

  return {
    visitors: counts?.visitors ?? 0,
    pageviews: counts?.pageviews ?? 0,
    pages,
  };
}

export interface VitalSummary {
  metric: string;
  p75: number;
  samples: number;
  good: number;
  needsImprovement: number;
  poor: number;
}

type PageVital = { path: string; metric: string; p75: number; samples: number };

/** False when an active filter is not one of VITALS_FILTERS. */
export function canFilterVitals(filters: Filters = {}): boolean {
  return Object.entries(filters).every(
    ([key, value]) => value === undefined || VITALS_FILTERS.includes(key),
  );
}

export async function getWebVitals(
  ch: ClickHouseClient,
  q: RangeQuery,
): Promise<{
  summary: VitalSummary[];
  pages: PageVital[];
  /** Set when an active filter is not one of VITALS_FILTERS, so no samples are returned. */
  unsupportedFilter?: true;
}> {
  if (!canFilterVitals(q.filters)) {
    // Unfiltered numbers under an active filter would mislead; report no samples instead.
    return { summary: [], pages: [], unsupportedFilter: true };
  }

  const w = where(q, true);
  // One sample per page load and metric. A page sends CLS and INP again when they grow, and they
  // only grow, so its largest value is the final one. Ratings rise with the value: the worst one
  // (as 1 good, 2 needs improvement, 3 poor) is the final value's.
  // One group per page load: hashed keys keep groups small, and the GROUP BY spills to disk
  // (about 0.3 GB for 2M page loads instead of 2.3 GB). The hash also seeds quantileDeterministic,
  // so p75 does not change between identical requests.
  const samples = (path: string) => `
    SELECT cityHash64(page_load_id, metric_name) AS load, any(metric_name) AS metric,
           max(metric_value) AS value,
           max(indexOf(['good', 'needs-improvement', 'poor'], rating)) AS rank${path}
    FROM analytics.web_vitals WHERE ${w.sql}
    GROUP BY load`;
  const [summary, pages] = await Promise.all([
    rows<VitalSummary>(
      ch,
      `SELECT metric, quantileDeterministic(0.75)(value, load) AS p75, count() AS samples,
              countIf(rank = 1) AS good, countIf(rank = 2) AS needsImprovement, countIf(rank = 3) AS poor
       FROM (${samples("")}) GROUP BY metric ORDER BY metric ${SPILL}`,
      w.params,
    ),
    rows<PageVital>(
      ch,
      `SELECT path, metric, quantileDeterministic(0.75)(value, load) AS p75, count() AS samples
       FROM (${samples(", any(url_path) AS path")})
       GROUP BY path, metric ORDER BY samples DESC LIMIT 40 ${SPILL}`,
      w.params,
    ),
  ]);

  return { summary, pages };
}

/** 24h pageviews/visitors per website for the overview list. */
export async function getWebsiteSummaries(
  ch: ClickHouseClient,
  websiteIds: string[],
) {
  if (websiteIds.length === 0) {
    return [];
  }

  return rows<{ websiteId: string; pageviews: number; visitors: number }>(
    ch,
    `SELECT toString(website_id) AS websiteId,
            countIf(event_type = ${EventType.Pageview}) AS pageviews, uniq(visitor_id) AS visitors
     FROM analytics.events
     WHERE website_id IN {ids:Array(UUID)} AND created_at >= now() - INTERVAL 1 DAY
       AND ${NOT_ENGAGEMENT}
     GROUP BY website_id`,
    { ids: websiteIds },
  );
}

export interface FunnelStepInput {
  type: "pageview" | "event";
  /** Path (trailing `*` = prefix match) or custom event name. */
  value: string;
}

/** SQL matching the events that complete a funnel step or goal. Binds its value as `param` in `params`. */
export function stepCondition(
  step: FunnelStepInput,
  param: string,
  params: Params,
): string {
  const prefix = step.type === "pageview" && step.value.endsWith("*");

  params[param] = prefix ? step.value.slice(0, -1) : step.value;

  if (step.type === "event") {
    return `(event_type = ${EventType.Custom} AND event_name = {${param}:String})`;
  }

  return prefix
    ? `(event_type = ${EventType.Pageview} AND startsWith(url_path, {${param}:String}))`
    : `(event_type = ${EventType.Pageview} AND url_path = {${param}:String})`;
}

/** Both counts can be `uniq` estimates, so a rate near 100% is capped there. */
export const conversionRate = (conversions: string, visitors: string) =>
  `if(${visitors} = 0, 0, least(1, ${conversions} / ${visitors}))`;

/** windowFunnel takes at most 32 conditions. */
export const MAX_FUNNEL_STEPS = 32;

/** Visitors reaching each step, in order, within `windowSeconds` (ClickHouse windowFunnel). */
export async function getFunnel(
  ch: ClickHouseClient,
  q: RangeQuery & { steps: FunnelStepInput[]; windowSeconds: number },
): Promise<{ step: number; visitors: number }[]> {
  if (q.steps.length === 0) {
    return [];
  }

  if (q.steps.length > MAX_FUNNEL_STEPS) {
    throw new Error(`A funnel has at most ${MAX_FUNNEL_STEPS} steps`);
  }

  const w = where(q);
  // Millisecond timestamps, so the window is in ms too.
  const params: Params = { ...w.params, window: q.windowSeconds * 1000 };
  const conditions = q.steps.map((step, i) =>
    stepCondition(step, `s${i}`, params),
  );
  // Filters pick the visitors with a matching event; their steps still match on their own.
  const scope = [...conditions, ...(w.filter ? [`(${w.filter})`] : [])];
  const having = w.filter ? `HAVING countIf(${w.filter}) > 0` : "";
  // strict_increase: one event (or two in the same millisecond) cannot complete two steps.
  const levels = await rows<{ level: number; visitors: number }>(
    ch,
    `SELECT level, count() AS visitors FROM (
       SELECT visitor_id,
              windowFunnel({window:UInt64}, 'strict_increase')(toUInt64(toUnixTimestamp64Milli(created_at)), ${conditions.join(", ")}) AS level
       FROM analytics.events
       WHERE ${w.range} AND (${scope.join(" OR ")})
       GROUP BY visitor_id ${having}
     )
     WHERE level > 0 GROUP BY level ${SPILL}`,
    params,
  );

  // windowFunnel returns the deepest step reached; a visitor at level n also passed steps 1..n.
  return q.steps.map((_, i) => ({
    step: i + 1,
    visitors: levels
      .filter((l) => l.level >= i + 1)
      .reduce((sum, l) => sum + l.visitors, 0),
  }));
}
