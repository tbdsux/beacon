import { EventType, type RevenueMetricType } from "@beacon/shared";
import type { ClickHouseClient } from "@clickhouse/client";
import {
  CHANNEL,
  NOT_ENGAGEMENT,
  rows,
  SPILL,
  where,
  type RangeQuery,
} from "./analytics";

const CURRENCY = "upper(event_props['currency'])";
// Decimal parsing alone would read "1.2.3" as 1.23. Ten decimals keep float noise such as
// 2.0999999999999996 from adding up; 15 integer digits keep sums far inside Decimal128.
const AMOUNT = "toDecimal128OrZero(event_props['revenue'], 10)";
/** Custom events with a usable `revenue` and `currency`. Refunds are negative amounts. */
const HAS_REVENUE = `(event_type = ${EventType.Custom}
  AND match(event_props['revenue'], '^-?[0-9]{1,15}([.][0-9]+)?$') AND match(${CURRENCY}, '^[A-Z]{3}$'))`;

export interface RevenueRow {
  currency: string;
  revenue: number;
  /** Events that carried it. */
  count: number;
}

/** Revenue belongs to a visit, so filters pick the visits with a matching event, as in getOverview. */
function visitScope(w: ReturnType<typeof where>): string {
  return w.filter
    ? ` AND visit_id IN (SELECT visit_id FROM analytics.events WHERE ${w.sql} AND ${NOT_ENGAGEMENT})`
    : "";
}

/** Revenue per currency, the most used one first. Currencies are never converted or summed together. */
export async function getRevenue(
  ch: ClickHouseClient,
  q: RangeQuery,
): Promise<RevenueRow[]> {
  const w = where(q);

  return rows<RevenueRow>(
    ch,
    `SELECT ${CURRENCY} AS currency, sum(${AMOUNT}) AS revenue, count() AS count
     FROM analytics.events
     WHERE ${w.range} AND ${HAS_REVENUE}${visitScope(w)}
     GROUP BY currency ORDER BY count DESC, currency`,
    w.params,
  );
}

/** Revenue of the named events, for goals: filters pick visitors here, to match getGoalStats. */
export async function getEventRevenue(
  ch: ClickHouseClient,
  q: RangeQuery & { eventNames: string[] },
): Promise<(RevenueRow & { eventName: string })[]> {
  if (q.eventNames.length === 0) {
    return [];
  }

  const w = where(q);
  const scope = w.filter
    ? ` AND visitor_id IN (SELECT visitor_id FROM analytics.events WHERE ${w.sql} AND ${NOT_ENGAGEMENT})`
    : "";

  return rows<RevenueRow & { eventName: string }>(
    ch,
    `SELECT event_name AS eventName, ${CURRENCY} AS currency, sum(${AMOUNT}) AS revenue, count() AS count
     FROM analytics.events
     WHERE ${w.range} AND ${HAS_REVENUE} AND event_name IN {eventNames:Array(String)}${scope}
     GROUP BY eventName, currency ORDER BY count DESC, currency`,
    { ...w.params, eventNames: q.eventNames },
  );
}

/** Read on the visit's first pageview, the only event that carries its source. */
const VISIT_COLUMNS: Record<Exclude<RevenueMetricType, "pages">, string> = {
  channels: CHANNEL,
  referrers: "referrer_domain",
  utmSource: "utm_source",
  utmMedium: "utm_medium",
  utmCampaign: "utm_campaign",
  utmTerm: "utm_term",
  utmContent: "utm_content",
  entry: "url_path",
};

export interface RevenueBreakdownRow {
  /** Empty when the visit has none, so rows still add up to the total. */
  value: string;
  revenue: number;
  count: number;
}

/** One currency's revenue by where its visits came from, or by the page the event fired on. */
export async function getRevenueBreakdown(
  ch: ClickHouseClient,
  q: RangeQuery & { type: RevenueMetricType; currency: string; limit: number },
): Promise<RevenueBreakdownRow[]> {
  const w = where(q);
  const params = { ...w.params, currency: q.currency, limit: q.limit };
  const sale = `${HAS_REVENUE} AND ${CURRENCY} = {currency:String}`;
  const source =
    q.type === "pages"
      ? `SELECT url_path AS value, ${AMOUNT} AS amount, 1 AS sales
         FROM analytics.events WHERE ${w.range} AND ${sale}${visitScope(w)}`
      : `SELECT argMinIf(${VISIT_COLUMNS[q.type]}, created_at, event_type = ${EventType.Pageview}) AS value,
                sumIf(${AMOUNT}, ${w.range} AND ${sale}) AS amount, countIf(${w.range} AND ${sale}) AS sales
         FROM analytics.events WHERE ${w.visits}${visitScope(w)}
         GROUP BY visit_id HAVING sales > 0`;

  return rows<RevenueBreakdownRow>(
    ch,
    `SELECT value, sum(amount) AS revenue, sum(sales) AS count
     FROM (${source})
     GROUP BY value ORDER BY revenue DESC, value LIMIT {limit:UInt32} ${SPILL}`,
    params,
  );
}
