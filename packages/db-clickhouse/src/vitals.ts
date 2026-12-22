import type { ClickHouseClient } from "@clickhouse/client";
import {
  canFilterVitals,
  type RangeQuery,
  rows,
  SPILL,
  where,
} from "./analytics";

const CAUSE_LIMIT = 10;

export interface VitalCauseRow {
  metric: string;
  path: string;
  /** A data-beacon-label or a short selector. */
  target: string;
  /** The image most often behind an LCP; empty for text and other metrics. */
  url: string;
  /** "pointer" or "keyboard" for INP, else empty. */
  interaction: string;
  p75: number;
  samples: number;
  /** Of `samples`, the page loads rated needs-improvement or poor. */
  slow: number;
}

/** For each metric, the elements (per page) most often behind needs-improvement and poor scores. */
export async function getVitalCauses(
  ch: ClickHouseClient,
  q: RangeQuery,
): Promise<VitalCauseRow[]> {
  if (!canFilterVitals(q.filters)) {
    return [];
  }

  const w = where(q, true);

  // CLS and INP are sent again as they grow, so argMax takes the cause of the value that is kept.
  return rows<VitalCauseRow>(
    ch,
    `SELECT metric, path, cause.1 AS target, topK(1)(cause.2)[1] AS url, cause.3 AS interaction,
            quantileDeterministic(0.75)(value, load) AS p75, count() AS samples,
            countIf(rank > 1) AS slow
     FROM (
       SELECT cityHash64(page_load_id, metric_name) AS load, any(metric_name) AS metric,
              any(url_path) AS path, max(metric_value) AS value,
              max(indexOf(['good', 'needs-improvement', 'poor'], rating)) AS rank,
              argMax((target, target_url, interaction_type), metric_value) AS cause
       FROM analytics.web_vitals WHERE ${w.sql} AND metric_name != 'TTFB'
       GROUP BY load
     )
     WHERE cause.1 != ''
     GROUP BY metric, path, target, interaction HAVING slow > 0
     ORDER BY slow DESC, p75 DESC, path, target
     LIMIT ${CAUSE_LIMIT} BY metric ${SPILL}`,
    w.params,
  );
}
