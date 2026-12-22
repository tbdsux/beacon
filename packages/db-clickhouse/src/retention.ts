import { EventType } from "@beacon/shared";
import type { ClickHouseClient } from "@clickhouse/client";
import {
  NOT_ENGAGEMENT,
  rows,
  SPILL,
  where,
  type RangeQuery,
} from "./analytics";

export type RetentionPeriod = "day" | "week" | "month";

/** The latest cohorts listed. Only daily cohorts over a long range reach it. */
export const MAX_COHORTS = 60;

/** `start` is the first day of the period holding a date; `later` is how many periods to follow. */
const PERIODS: Record<
  RetentionPeriod,
  { start: (date: string) => string; later: number }
> = {
  day: { start: (date) => date, later: 14 },
  week: { start: (date) => `toMonday(${date})`, later: 12 },
  month: { start: (date) => `toStartOfMonth(${date})`, later: 12 },
};

const DAY_MS = 86_400_000;

// What people did. Listed, so an event type added later has to be judged before it counts.
const ACTIVITY = [
  EventType.Pageview,
  EventType.Custom,
  EventType.Identify,
  EventType.OutboundClick,
  EventType.FileDownload,
  EventType.NotFound,
  EventType.FormSubmit,
].join(", ");

/** The start of the period `n` after the one starting on `date` (`YYYY-MM-DD`). */
function shift(period: RetentionPeriod, date: string, n: number): string {
  const day = new Date(`${date}T00:00:00Z`);

  if (period === "month") {
    day.setUTCMonth(day.getUTCMonth() + n);
  } else {
    day.setUTCDate(day.getUTCDate() + n * (period === "week" ? 7 : 1));
  }

  return day.toISOString().slice(0, 10);
}

export interface RetentionCohort {
  /** First day of the cohort's period in the site's timezone, `YYYY-MM-DD`. */
  start: string;
  /** Users first seen in that period. */
  users: number;
  /** Users active again 1, 2, … periods later, up to the period still running. */
  returned: number[];
  /** The last of these numbers (`users` when `returned` is empty) is for a period not over yet. */
  running: boolean;
}

export interface Retention {
  /** Oldest first, from the first one with users; empty when nobody was first seen in the range. */
  cohorts: RetentionCohort[];
  /** Set when the range starts before it (`YYYY-MM-DD`): earlier cohorts went over the limit. */
  listedFrom: string | null;
  /** False when the site has never identified anyone. */
  identified: boolean;
}

/**
 * Cohorts of identified users by the day, week (from Monday) or month they were first seen in all
 * stored history. The range picks the cohorts, each counted whole, and later activity counts past
 * its end. Filters pick users by the visit they were first identified in: matching any later visit
 * would favour the users who come back.
 */
export async function getRetention(
  ch: ClickHouseClient,
  q: RangeQuery & { timeZone: string; period: RetentionPeriod; now?: Date },
): Promise<Retention> {
  const { period } = q;
  const { start, later } = PERIODS[period];
  const startOf = (at: string) => start(`toDate(${at}, {tz:String})`);
  const now = q.now ?? new Date();
  const [bounds] = await rows<{ first: string; last: string; current: string }>(
    ch,
    `SELECT toString(${startOf("{from:DateTime64(3, 'UTC')}")}) AS first,
            toString(${startOf("{last:DateTime64(3, 'UTC')}")}) AS last,
            toString(${startOf("{now:DateTime64(3, 'UTC')}")}) AS current`,
    {
      tz: q.timeZone,
      from: q.from,
      // `to` is exclusive.
      last: new Date(Math.min(q.to.getTime() - 1, now.getTime())),
      now,
    },
  );

  if (!bounds) {
    throw new Error("ClickHouse returned no retention bounds");
  }

  const { last, current } = bounds;
  const starts: string[] = [];

  for (
    let date = last;
    date >= bounds.first && starts.length < MAX_COHORTS;
    date = shift(period, date, -1)
  ) {
    starts.unshift(date);
  }

  const first = starts[0];
  const listedFrom = first && first > bounds.first ? first : null;
  const cells = first
    ? await cohortCells(ch, q, { first, last, later, startOf, now })
    : [];
  const users = new Map(cells.map((c) => [`${c.start} ${c.later}`, c.users]));
  // Periods before the first new user are the site's past, not cohorts of nobody.
  const shown = starts.slice(starts.findIndex((d) => users.has(`${d} 0`)));

  if (cells.length === 0) {
    const seen = await rows(
      ch,
      `SELECT 1 FROM analytics.events
       WHERE website_id = {websiteId:UUID} AND event_type IN (${ACTIVITY}) AND distinct_id != '' LIMIT 1`,
      { websiteId: q.websiteId },
    );

    return { cohorts: [], listedFrom, identified: seen.length > 0 };
  }

  return {
    cohorts: shown.map((date) => {
      const returned = Array.from({ length: later }, (_, i) => i + 1)
        .filter((n) => shift(period, date, n) <= current)
        .map((n) => users.get(`${date} ${n}`) ?? 0);

      return {
        start: date,
        users: users.get(`${date} 0`) ?? 0,
        returned,
        running: shift(period, date, returned.length) === current,
      };
    }),
    listedFrom,
    identified: true,
  };
}

/** Users per cohort and number of periods later. Everyone is active in their first period (0). */
function cohortCells(
  ch: ClickHouseClient,
  q: RangeQuery & { timeZone: string; period: RetentionPeriod },
  c: {
    first: string;
    last: string;
    later: number;
    startOf: (at: string) => string;
    now: Date;
  },
) {
  // Visits last at most an hour and timezones reach 14 hours from UTC, so a day on each side holds
  // the whole first visit of everyone in these cohorts.
  const w = where({
    websiteId: q.websiteId,
    from: new Date(Date.parse(c.first) - DAY_MS),
    to: new Date(Date.parse(shift(q.period, c.last, 1)) + DAY_MS),
    ...(q.filters ? { filters: q.filters } : {}),
  });
  const picked = w.filter
    ? ` AND first_visit IN (
         SELECT visit_id FROM analytics.events WHERE ${w.range}
         GROUP BY visit_id HAVING countIf(distinct_id != '') > 0 AND countIf(${NOT_ENGAGEMENT} AND ${w.filter}) > 0)`
    : "";

  return rows<{ start: string; later: number; users: number }>(
    ch,
    `SELECT toString(cohort) AS start, dateDiff('${q.period}', cohort, active) AS later, count() AS users
     FROM (
       SELECT ${c.startOf("min(created_at)")} AS cohort,
              argMin(visit_id, (created_at, visit_id)) AS first_visit,
              arrayJoin(groupUniqArrayIf(${c.startOf("created_at")}, toDate(created_at, {tz:String}) BETWEEN {first:Date} AND {until:Date})) AS active
       FROM analytics.events
       WHERE website_id = {websiteId:UUID} AND event_type IN (${ACTIVITY}) AND distinct_id != ''
         AND created_at <= {now:DateTime64(3, 'UTC')}
       GROUP BY distinct_id
       HAVING cohort BETWEEN {first:Date} AND {last:Date}${picked}
     )
     WHERE later <= ${c.later}
     GROUP BY cohort, later ${SPILL}`,
    {
      ...w.params,
      tz: q.timeZone,
      first: c.first,
      last: c.last,
      until: shift(q.period, c.last, c.later + 1),
      now: c.now,
    },
  );
}
