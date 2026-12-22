import {
  ALERT_METRICS,
  alertConfigSchema,
  currencySchema,
  GOAL_ALERT_METRICS,
  VITALS_FILTERS,
  WEB_VITAL_METRICS,
  webhookUrlIssue,
  type AlertConfig,
} from "@beacon/shared";
import { z } from "zod";
import { filtersSchema } from "./analytics";

export const isVitalMetric = (metric: string | undefined) =>
  (WEB_VITAL_METRICS as readonly (string | undefined)[]).includes(metric);

export const isGoalMetric = (metric: string | undefined) =>
  (GOAL_ALERT_METRICS as readonly (string | undefined)[]).includes(metric);

/** What a metric rule is missing or gets wrong, for the form and the server alike. */
export function metricRuleIssues(
  config: Omit<AlertConfig, "target">,
  goalId: string | null,
) {
  const { metric, direction, threshold, windowHours, currency } = config;
  const issues: {
    field: keyof AlertConfig | "goalId";
    message: string;
  }[] = [];

  if (!metric) {
    issues.push({ field: "metric", message: "Pick a metric" });
  } else if (isGoalMetric(metric) && !goalId) {
    issues.push({ field: "goalId", message: "Pick a goal" });
  } else if (
    metric === "revenue" &&
    !currencySchema.safeParse(currency).success
  ) {
    issues.push({
      field: "currency",
      message: "Enter a currency code like EUR",
    });
  } else if (
    isVitalMetric(metric) &&
    Object.keys(config.filters ?? {}).some((k) => !VITALS_FILTERS.includes(k))
  ) {
    issues.push({
      field: "filters",
      message:
        "Web Vitals can only be filtered by page, browser, device and country",
    });
  }

  if (!direction) {
    issues.push({ field: "direction", message: "Pick above or below" });
  }

  if (!windowHours) {
    issues.push({ field: "windowHours", message: "Pick a time window" });
  }

  if (threshold === undefined || !(threshold >= 0)) {
    issues.push({ field: "threshold", message: "Enter a number" });
  } else if (metric && ALERT_METRICS[metric].unit === "%" && threshold > 100) {
    issues.push({ field: "threshold", message: "Enter at most 100%" });
  }

  return issues;
}

export const alertInputSchema = z
  .object({
    id: z.uuid().optional(),
    websiteId: z.uuid(),
    type: z.enum([
      "digest",
      "spike",
      "zero_traffic",
      "vitals_regression",
      "metric",
    ]),
    channel: z.enum(["email", "webhook"]),
    /** Goal metrics only. */
    goalId: z.uuid().nullable().default(null),
    config: alertConfigSchema.extend({ filters: filtersSchema.optional() }),
    isActive: z.boolean(),
  })
  .superRefine((v, ctx) => {
    // The worker POSTs webhooks from inside the Docker network, so internal targets are refused here too.
    const issue =
      v.channel === "email"
        ? z.email().safeParse(v.config.target).success
          ? null
          : "Enter an email address"
        : webhookUrlIssue(v.config.target);

    if (issue) {
      ctx.addIssue({
        code: "custom",
        message: issue,
        path: ["config", "target"],
      });
    }

    // Zero-traffic thresholds are a window of whole hours (the worker scans that many hours back).
    const hours = v.config.threshold;

    if (
      v.type === "zero_traffic" &&
      hours !== undefined &&
      !(Number.isInteger(hours) && hours >= 1 && hours <= 720)
    ) {
      ctx.addIssue({
        code: "custom",
        message: "Enter a whole number of hours between 1 and 720",
        path: ["config", "threshold"],
      });
    }

    // Any traffic is at least 0× the average.
    if (v.type === "spike" && v.config.threshold === 0) {
      ctx.addIssue({
        code: "custom",
        message: "Enter a number above 0",
        path: ["config", "threshold"],
      });
    }

    if (v.type === "metric") {
      for (const { field, message } of metricRuleIssues(v.config, v.goalId)) {
        ctx.addIssue({
          code: "custom",
          message,
          path: field === "goalId" ? [field] : ["config", field],
        });
      }
    }
  })
  .transform((v) => ({
    ...v,
    // Deleting a goal deletes its rules, so a rule of another kind must not keep pointing at one.
    goalId:
      v.type === "metric" && isGoalMetric(v.config.metric) ? v.goalId : null,
  }));
