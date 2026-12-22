import type { ClickHouseClient } from "@clickhouse/client";
import {
  canFilterVitals,
  type RangeQuery,
  rows,
  SPILL,
  where,
} from "./analytics";

/** What it takes to call a p75 change real, next to MIN_CHANGE. */
interface Evidence {
  /** Page loads needed on each side of the deploy. */
  samples: number;
  /** Change relative to the old p75. */
  ratio: number;
  /** Highest chance that a difference this large is no real change. */
  pValue: number;
}

const EVIDENCE: Evidence = { samples: 30, ratio: 0.1, pValue: 0.01 };

/** For alerts, which look again every few minutes: each look is another chance to be fooled. */
const STRICT_EVIDENCE: Evidence = { samples: 100, ratio: 0.2, pValue: 0.001 };

const ROUTE_LIMIT = 20;
const CAUSE_LIMIT = 10;

// Smallest p75 change that counts: under it a visitor notices nothing.
const MIN_CHANGE: Record<string, number> = {
  LCP: 200,
  INP: 40,
  CLS: 0.02,
  TTFB: 100,
};

// "Good" limits (https://web.dev/articles/vitals), which put milliseconds and CLS on one scale.
const BY_THRESHOLD =
  "transform(metric, ['LCP', 'INP', 'CLS', 'TTFB'], [2500, 200, 0.1, 800], 1)";

const MAX_SPAN_MS = 7 * 86_400_000;

/**
 * The time to compare around a deploy: as long before as after, at most 7 days, and not reaching
 * into the deploys on either side. `complete` once waiting longer adds nothing.
 */
export function deployRange(
  deployedAt: Date,
  { previous, next }: { previous?: Date; next?: Date },
  now = new Date(),
): { from: Date; to: Date; complete: boolean } {
  const at = deployedAt.getTime();
  const elapsed = Math.max(0, now.getTime() - at);
  const span = Math.min(
    MAX_SPAN_MS,
    elapsed,
    previous ? at - previous.getTime() : Infinity,
    next ? next.getTime() - at : Infinity,
  );

  return {
    from: new Date(at - span),
    to: new Date(at + span),
    complete: span < elapsed,
  };
}

export type VitalVerdict = "worse" | "better" | "same" | "insufficient";

export interface VitalChange {
  metric: string;
  /** p75 before and after the deploy; null without page loads on that side. */
  before: number | null;
  after: number | null;
  beforeSamples: number;
  afterSamples: number;
  verdict: VitalVerdict;
}

type ChangeRow = Omit<VitalChange, "verdict"> & {
  /** Chance of a difference this large without a real change; null when it cannot be tested. */
  pValue: number | null;
};

function withVerdict<T extends ChangeRow>(
  { pValue, ...row }: T,
  evidence = EVIDENCE,
) {
  return { ...row, verdict: judge({ ...row, pValue }, evidence) };
}

/** "same" covers both no change and one too small, or too likely to be chance, to point at a deploy. */
export function judge(row: ChangeRow, evidence = EVIDENCE): VitalVerdict {
  const { metric, before, after, pValue } = row;

  if (
    before === null ||
    after === null ||
    Math.min(row.beforeSamples, row.afterSamples) < evidence.samples
  ) {
    return "insufficient";
  }

  const change = Math.abs(after - before);
  const clear =
    pValue !== null &&
    pValue < evidence.pValue &&
    change >= (MIN_CHANGE[metric] ?? Infinity) &&
    change >= before * evidence.ratio;

  if (!clear) {
    return "same";
  }

  return after > before ? "worse" : "better";
}

/**
 * p75 before and after `deployedAt` within the range, overall and per route: what got worse first,
 * then the rest by change, then routes with too few page loads.
 * A page load counts for the side of its first report, so a tab left open over a deploy still
 * counts as the old version.
 */
export async function getVitalChanges(
  ch: ClickHouseClient,
  q: RangeQuery & {
    deployedAt: Date;
    /** Overall verdicts need the evidence an alert calls for. */
    strict?: boolean;
  },
): Promise<{
  summary: VitalChange[];
  routes: (VitalChange & { path: string })[];
}> {
  if (!canFilterVitals(q.filters)) {
    return { summary: [], routes: [] };
  }

  const w = where(q, true);
  const params = { ...w.params, deployedAt: q.deployedAt };
  // One sample per page load and metric, as in getWebVitals.
  // The test runs on logarithms, since timings are skewed; it needs no more memory than an average.
  const changes = (group: "metric" | "path, metric") => `
    SELECT ${group},
           quantileDeterministicIf(0.75)(value, load, NOT isAfter) AS before,
           quantileDeterministicIf(0.75)(value, load, isAfter) AS after,
           countIf(NOT isAfter) AS beforeSamples, countIf(isAfter) AS afterSamples,
           welchTTest(log1p(value), isAfter).2 AS pValue
    FROM (
      SELECT cityHash64(page_load_id, metric_name) AS load, any(metric_name) AS metric,
             any(url_path) AS path, max(metric_value) AS value,
             min(created_at) >= {deployedAt:DateTime64(3, 'UTC')} AS isAfter
      FROM analytics.web_vitals WHERE ${w.sql}
      GROUP BY load
    )
    GROUP BY ${group}`;
  const [summary, routes] = await Promise.all([
    rows<ChangeRow>(
      ch,
      `${changes("metric")} ORDER BY metric ${SPILL}`,
      params,
    ),
    rows<ChangeRow & { path: string; pages: number }>(
      ch,
      `SELECT *, countIf(least(beforeSamples, afterSamples) >= {minSamples:UInt32})
                   OVER (PARTITION BY metric) AS pages
       FROM (${changes("path, metric")})
       ORDER BY least(beforeSamples, afterSamples) >= {minSamples:UInt32} DESC,
                ifNull(after > before AND pValue * pages < ${EVIDENCE.pValue}, false) DESC,
                (after - before) / ${BY_THRESHOLD} DESC,
                beforeSamples + afterSamples DESC, path, metric
       LIMIT ${ROUTE_LIMIT} ${SPILL}`,
      { ...params, minSamples: EVIDENCE.samples },
    ),
  ]);

  return {
    summary: summary.map((row) =>
      withVerdict(row, q.strict ? STRICT_EVIDENCE : EVIDENCE),
    ),
    // Every page compared is another chance to be fooled, so its p-value counts that many times
    // (Bonferroni). Without it, any deploy on a site with hundreds of pages "slows" a few.
    routes: routes.map(({ pages, pValue, ...row }) =>
      withVerdict({ ...row, pValue: pValue === null ? null : pValue * pages }),
    ),
  };
}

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
