import { EventType } from "@beacon/shared";
import type { ClickHouseClient } from "@clickhouse/client";
import {
  NOT_ENGAGEMENT,
  rows,
  SPILL,
  where,
  type RangeQuery,
} from "./analytics";

/** Pageviews read per visit, so one runaway visit cannot hold unbounded memory. */
export const MAX_PATH_PAGES = 100;
/** Pages in a path of `getTopPaths`. */
export const PATH_STEPS = 4;

const PAGEVIEW = `event_type = ${EventType.Pageview} AND url_path != ''`;
// Pageviews in the same millisecond are ordered by path, so every run sees the same visit.
const ORDER = "(created_at, url_path)";
/** A visit's pages in order; reloads and repeats of one page in a row count once. */
const PATH = `arrayCompact(tupleElement(groupArraySortedIf(${MAX_PATH_PAGES})(${ORDER}, ${PAGEVIEW}), 2))`;

/** Like getOverview: range and filters pick the visits with a matching event, and their whole path counts. */
function visits(q: RangeQuery) {
  const w = where(q);

  return {
    params: w.params,
    // Only a filter can match other events, so without one just the pageviews are read.
    from: `FROM analytics.events WHERE ${w.visits}${w.filter ? "" : ` AND ${PAGEVIEW}`} GROUP BY visit_id`,
    matched: ` AND countIf(${NOT_ENGAGEMENT} AND ${w.sql}) > 0`,
  };
}

/**
 * The most viewed pages of the visits that the filters pick. Pages with a matching pageview come
 * first, so a filter on the page finds one below the limit.
 */
export async function getJourneyPages(
  ch: ClickHouseClient,
  q: RangeQuery & { limit: number },
): Promise<string[]> {
  const w = where(q);
  const found = await rows<{ path: string }>(
    ch,
    `SELECT url_path AS path
     FROM analytics.events
     WHERE ${w.range} AND ${PAGEVIEW}${w.filter ? ` AND visit_id IN (SELECT visit_id FROM analytics.events WHERE ${w.sql} AND ${NOT_ENGAGEMENT})` : ""}
     GROUP BY path
     ORDER BY ${w.filter ? `countIf(${w.filter}) > 0 DESC, ` : ""}uniq(visit_id) DESC, path LIMIT {limit:UInt32} ${SPILL}`,
    { ...w.params, limit: q.limit },
  );

  return found.map((r) => r.path);
}

export interface PageVisits {
  path: string;
  visits: number;
}

export interface PageJourney {
  /** Visits that viewed the page. */
  visits: number;
  /** Visits that started on the page. */
  entered: number;
  /** Visits that ended on the page. */
  left: number;
  before: PageVisits[];
  after: PageVisits[];
}

/**
 * The pages seen right before and right after `page`. A visit counts once per neighbour, however
 * often it made that step, and has several when it returned to `page`: shares can pass 100%.
 */
export async function getPageJourney(
  ch: ClickHouseClient,
  q: RangeQuery & { page: string; limit: number },
): Promise<PageJourney> {
  const v = visits(q);
  // Neighbours in `path` where the page next to them (`popped` on the other end) is the chosen one.
  const neighbours = (side: string, own: string, other: string) =>
    `arrayMap(p -> ('${side}', p), arrayDistinct(arrayFilter((p, at) -> at = {page:String}, ${own}(path), ${other}(path))))`;
  // An empty path marks the visit itself: viewed the page, entered on it, left from it.
  const found = await rows<{ side: string; path: string; visits: number }>(
    ch,
    `SELECT step.1 AS side, step.2 AS path, count() AS visits
     FROM (
       SELECT arrayJoin(arrayConcat(
                [('page', '')],
                if(path[1] = {page:String}, [('before', '')], []),
                if(last = {page:String}, [('after', '')], []),
                ${neighbours("before", "arrayPopBack", "arrayPopFront")},
                ${neighbours("after", "arrayPopFront", "arrayPopBack")}
              )) AS step
       FROM (
         SELECT ${PATH} AS path, argMaxIf(url_path, ${ORDER}, ${PAGEVIEW}) AS last
         ${v.from} HAVING countIf(${PAGEVIEW} AND url_path = {page:String}) > 0${v.matched}
       )
     )
     GROUP BY side, path
     ORDER BY path = '' DESC, visits DESC, path LIMIT {limit:UInt32} + 1 BY side ${SPILL}`,
    { ...v.params, page: q.page, limit: q.limit },
  );
  const total = (side: string) =>
    found.find((r) => r.side === side && r.path === "")?.visits ?? 0;
  const pages = (side: string) =>
    found
      .filter((r) => r.side === side && r.path !== "")
      .slice(0, q.limit)
      .map((r) => ({ path: r.path, visits: r.visits }));

  return {
    visits: total("page"),
    entered: total("before"),
    left: total("after"),
    before: pages("before"),
    after: pages("after"),
  };
}

export interface TopPaths {
  /** Visits with a pageview. */
  visits: number;
  /** Those that saw one page only; they have no path to list. */
  singlePage: number;
  paths: { pages: string[]; visits: number }[];
}

/** The most common first pages of a visit, up to `PATH_STEPS`, among visits that saw two or more. */
export async function getTopPaths(
  ch: ClickHouseClient,
  q: RangeQuery & { limit: number },
): Promise<TopPaths> {
  const v = visits(q);
  // Each visit also counts toward the total, under an empty path. One-page visits share [''].
  const found = await rows<{ pages: string[]; visits: number }>(
    ch,
    `SELECT pages, count() AS visits
     FROM (
       SELECT arrayJoin([[], if(length(path) = 1, [''], arraySlice(path, 1, ${PATH_STEPS}))]) AS pages
       FROM (SELECT ${PATH} AS path ${v.from} HAVING countIf(${PAGEVIEW}) > 0${v.matched})
     )
     GROUP BY pages
     ORDER BY length(pages) > 1, visits DESC, pages LIMIT {limit:UInt32} + 2 ${SPILL}`,
    { ...v.params, limit: q.limit },
  );

  return {
    visits: found.find((r) => r.pages.length === 0)?.visits ?? 0,
    singlePage: found.find((r) => r.pages.length === 1)?.visits ?? 0,
    paths: found.filter((r) => r.pages.length > 1).slice(0, q.limit),
  };
}
