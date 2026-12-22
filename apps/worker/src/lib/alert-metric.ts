import {
  getGoalStats,
  getOverview,
  getRevenue,
  getWebVitals,
  type ClickHouseClient,
  type FunnelStepInput,
  type RangeQuery,
} from "@beacon/db-clickhouse";
import type { AlertMetric, MetricAlertConfig } from "@beacon/shared";

export interface Measurement {
  /** In the metric's unit (see ALERT_METRICS), like the threshold. */
  value: number;
  /** What the value was measured on, e.g. 812 visitors. Null for a plain count, which needs no minimum. */
  sample: { count: number; of: "visitors" | "visits" | "page loads" } | null;
}

/** The metric's current value, or null when its goal no longer exists. */
export async function measure(
  ch: ClickHouseClient,
  config: MetricAlertConfig,
  goal: FunnelStepInput | null,
  range: RangeQuery,
): Promise<Measurement | null> {
  const metric: AlertMetric = config.metric;
  // Few completions or little revenue only mean something once enough visitors could have converted.
  const visitorsIfBelow = (count: number): Measurement["sample"] =>
    config.direction === "below" ? { count, of: "visitors" } : null;

  switch (metric) {
    case "visitors":
    case "pageviews":
    case "visits":
      return { value: (await getOverview(ch, range))[metric], sample: null };
    case "bounceRate":
    case "avgDuration": {
      const overview = await getOverview(ch, range);

      return {
        value:
          metric === "bounceRate"
            ? overview.bounceRate * 100
            : overview.avgDuration,
        sample: { count: overview.visits, of: "visits" },
      };
    }

    case "goalCompletions":
    case "goalConversionRate": {
      const [stats] = goal
        ? await getGoalStats(ch, { ...range, goals: [goal] })
        : [];

      if (!stats) {
        return null;
      }

      return metric === "goalCompletions"
        ? {
            value: stats.completions,
            sample: visitorsIfBelow(stats.visitors),
          }
        : {
            value: stats.conversionRate * 100,
            sample: { count: stats.visitors, of: "visitors" },
          };
    }

    case "revenue": {
      const [totals, overview] = await Promise.all([
        getRevenue(ch, range),
        getOverview(ch, range),
      ]);

      return {
        value: totals.find((r) => r.currency === config.currency)?.revenue ?? 0,
        sample: visitorsIfBelow(overview.visitors),
      };
    }

    default: {
      const { summary } = await getWebVitals(ch, range);
      const vital = summary.find((s) => s.metric === metric);

      return {
        value: vital?.p75 ?? 0,
        sample: { count: vital?.samples ?? 0, of: "page loads" },
      };
    }
  }
}
