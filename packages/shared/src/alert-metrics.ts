/** What a `metric` alert can watch. `unit` is also the unit of its threshold: a 2 on a "%" metric means 2%. */
export const ALERT_METRICS = {
  visitors: { label: "Visitors", unit: "" },
  pageviews: { label: "Pageviews", unit: "" },
  visits: { label: "Visits", unit: "" },
  bounceRate: { label: "Bounce rate", unit: "%" },
  avgDuration: { label: "Average visit duration", unit: "s" },
  goalCompletions: { label: "Goal completions", unit: "" },
  goalConversionRate: { label: "Goal conversion rate", unit: "%" },
  revenue: { label: "Revenue", unit: "currency" },
  LCP: { label: "LCP (p75)", unit: "ms" },
  INP: { label: "INP (p75)", unit: "ms" },
  CLS: { label: "CLS (p75)", unit: "" },
  TTFB: { label: "TTFB (p75)", unit: "ms" },
} as const;

export type AlertMetric = keyof typeof ALERT_METRICS;

export const ALERT_METRIC_KEYS = Object.keys(ALERT_METRICS) as [
  AlertMetric,
  ...AlertMetric[],
];

export const GOAL_ALERT_METRICS: readonly AlertMetric[] = [
  "goalCompletions",
  "goalConversionRate",
];

/** Visitors, visits or page loads the window needs before a rate, average or p75 can be judged. */
export const ALERT_MIN_SAMPLE = 50;

/** Hours a metric alert looks back, ending now. */
export const ALERT_WINDOWS = {
  1: "last hour",
  6: "last 6 hours",
  24: "last 24 hours",
  168: "last 7 days",
  720: "last 30 days",
} as const;

export type AlertWindow = keyof typeof ALERT_WINDOWS;

const UNIT_FORMATS = {
  "": { decimals: 4, suffix: "" },
  "%": { decimals: 2, suffix: "%" },
  s: { decimals: 1, suffix: " s" },
  ms: { decimals: 0, suffix: " ms" },
  currency: { decimals: 2, suffix: "" },
} as const;

/** "1.43%", "2,600 ms", "EUR 1,250.50": a value or threshold in the metric's unit. */
export function formatAlertValue(
  metric: AlertMetric,
  value: number,
  currency?: string,
): string {
  const { unit } = ALERT_METRICS[metric];

  if (unit === "currency" && currency) {
    return new Intl.NumberFormat("en", {
      style: "currency",
      currency,
      currencyDisplay: "code",
    })
      .format(value)
      .replace("\u00a0", " ");
  }

  const { decimals, suffix } = UNIT_FORMATS[unit];

  return `${new Intl.NumberFormat("en", { maximumFractionDigits: decimals }).format(value)}${suffix}`;
}

/** "Goal conversion rate for Signup below 2%" for alert titles and the alert list. */
export function describeMetricAlert(
  config: {
    metric: AlertMetric;
    direction: "above" | "below";
    threshold: number;
    currency?: string | undefined;
  },
  goalName?: string,
): string {
  const label = ALERT_METRICS[config.metric].label;

  return `${goalName ? `${label} for ${goalName}` : label} ${config.direction} ${formatAlertValue(config.metric, config.threshold, config.currency)}`;
}
