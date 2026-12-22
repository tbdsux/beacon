import type { ClickHouseClient } from "@clickhouse/client";
import {
  NOT_ENGAGEMENT,
  rows,
  SPILL,
  stepCondition,
  where,
  type FunnelStepInput,
  type Params,
  type RangeQuery,
} from "./analytics";

export interface GoalStats {
  /** Unique visitors in the range: what the rate is out of. */
  visitors: number;
  /** Unique visitors who completed the goal. */
  conversions: number;
  completions: number;
  conversionRate: number;
}

/**
 * Stats for each goal, in the order given, from one scan. As in getFunnel, filters pick the visitors
 * with a matching event and the goal still matches on its own.
 */
export async function getGoalStats(
  ch: ClickHouseClient,
  q: RangeQuery & { goals: FunnelStepInput[] },
): Promise<GoalStats[]> {
  if (q.goals.length === 0) {
    return [];
  }

  const w = where(q);
  const params: Params = { ...w.params };
  const matches = q.goals.map(
    (goal, i) => `toUInt64${stepCondition(goal, `g${i}`, params)}`,
  );
  const having = w.filter ? `HAVING countIf(${w.filter}) > 0` : "";
  const [row] = await rows<{
    visitors: number;
    completions: number[];
    conversions: number[];
  }>(
    ch,
    `SELECT count() AS visitors, sumForEach(done) AS completions,
            sumForEach(arrayMap(n -> toUInt64(n > 0), done)) AS conversions
     FROM (
       SELECT visitor_id, sumForEach([${matches.join(", ")}]) AS done
       FROM analytics.events WHERE ${w.range} AND ${NOT_ENGAGEMENT}
       GROUP BY visitor_id ${having}
     ) ${SPILL}`,
    params,
  );
  const visitors = row?.visitors ?? 0;

  return q.goals.map((_, i) => {
    const conversions = row?.conversions[i] ?? 0;

    return {
      visitors,
      conversions,
      completions: row?.completions[i] ?? 0,
      conversionRate: visitors === 0 ? 0 : conversions / visitors,
    };
  });
}
