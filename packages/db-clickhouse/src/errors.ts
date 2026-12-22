import type { FilterKey } from "@beacon/shared";
import type { ClickHouseClient } from "@clickhouse/client";
import {
  condition,
  FILTER_COLUMNS,
  type RangeQuery,
  rows,
  SPILL,
  where,
} from "./analytics";

export interface JsError {
  message: string;
  /** Script URL without its query; empty when the browser did not say. */
  source: string;
  count: number;
  /** Page loads it happened in. Rows carry no visitor or visit id, so visitors cannot be counted. */
  pageLoads: number;
  firstSeen: string;
  lastSeen: string;
  /** The most affected pages and browsers, at most 5 of each. */
  pages: string[];
  browsers: string[];
  /** Where the latest one happened. */
  line: number;
  column: number;
  stack: string;
}

// Filters that js_errors rows carry themselves (same column names as in events).
const ERROR_FILTERS = new Set<string>([
  "path",
  "browser",
  "browserVersion",
  "os",
  "device",
  "country",
] satisfies FilterKey[]);

/** Uncaught JavaScript errors, grouped by message and source, most frequent first. */
export async function getJsErrors(
  ch: ClickHouseClient,
  q: RangeQuery,
): Promise<{
  errors: JsError[];
  /** Set when an active filter is not one of ERROR_FILTERS, so nothing is returned. */
  unsupportedFilter?: true;
}> {
  const { range, params } = where({ ...q, filters: undefined });
  const conditions = [range];

  for (const [key, match] of Object.entries(q.filters ?? {})) {
    if (!match) {
      continue;
    }

    if (!ERROR_FILTERS.has(key)) {
      return { errors: [], unsupportedFilter: true };
    }

    // Per row, unlike where(): these rows have no visit to exclude as a whole.
    const param = `f${conditions.length}`;

    params[param] = match.values;
    conditions.push(
      condition(FILTER_COLUMNS[key as FilterKey], match.op, param),
    );
  }

  const time = (at: string) =>
    `formatDateTime(${at}, '%Y-%m-%dT%H:%i:%S.%fZ', 'UTC')`;

  return {
    errors: await rows<JsError>(
      ch,
      `SELECT message, source, count() AS count, uniq(page_load_id) AS pageLoads,
              ${time("min(created_at)")} AS firstSeen, ${time("max(created_at)")} AS lastSeen,
              topK(5)(url_path) AS pages, topK(5)(trimRight(concat(browser, ' ', browser_version))) AS browsers,
              argMax(line, created_at) AS line, argMax(column, created_at) AS column,
              argMax(stack, created_at) AS stack
       FROM analytics.js_errors WHERE ${conditions.join(" AND ")}
       GROUP BY message, source ORDER BY count DESC, lastSeen DESC LIMIT 100 ${SPILL}`,
      params,
    ),
  };
}
