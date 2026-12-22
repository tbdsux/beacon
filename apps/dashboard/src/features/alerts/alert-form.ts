import {
  ALERT_METRIC_KEYS,
  webhookUrlIssue,
  type AlertConfig,
  type AlertWindow,
  type Filters,
} from "@beacon/shared";
import { z } from "zod";
import { isGoalMetric, metricRuleIssues } from "@/lib/schemas/alerts";

const fields = z.object({
  websiteId: z.uuid("Pick a website"),
  type: z.enum([
    "digest",
    "spike",
    "zero_traffic",
    "vitals_regression",
    "metric",
  ]),
  channel: z.enum(["email", "webhook"]),
  target: z.string().trim().min(1, "Required"),
  frequency: z.enum(["daily", "weekly"]),
  threshold: z.string(),
  format: z.enum(["generic", "discord", "slack", "telegram"]),
  isActive: z.boolean(),
  metric: z.enum(ALERT_METRIC_KEYS),
  direction: z.enum(["above", "below"]),
  windowHours: z.string(),
  goalId: z.string(),
  currency: z.string(),
  filters: z.custom<Filters>(),
});

export type AlertFormValues = z.input<typeof fields>;

export const alertFormSchema = fields.superRefine((v, ctx) => {
  // Same rules the server applies, shown before the round trip.
  const issue =
    v.channel === "webhook" && v.target.trim()
      ? webhookUrlIssue(v.target.trim())
      : null;

  if (issue) {
    ctx.addIssue({ code: "custom", message: issue, path: ["target"] });
  }

  if (v.type === "metric") {
    for (const { field, message } of metricRuleIssues(
      metricConfig(v),
      v.goalId || null,
    )) {
      ctx.addIssue({ code: "custom", message, path: [field] });
    }
  }
});

export interface AlertRule {
  id: string;
  websiteId: string;
  type: AlertFormValues["type"];
  channel: AlertFormValues["channel"];
  isActive: boolean;
  goalId: string | null;
  config: AlertConfig;
}

export function initialValues(
  rule: AlertRule | undefined,
  emailEnabled: boolean,
): AlertFormValues {
  const config = rule?.config;

  return {
    websiteId: rule?.websiteId ?? "",
    type: rule?.type ?? "digest",
    channel: rule?.channel ?? (emailEnabled ? "email" : "webhook"),
    target: config?.target ?? "",
    frequency: config?.frequency ?? "weekly",
    threshold: String(config?.threshold ?? ""),
    format: config?.format ?? "generic",
    isActive: rule?.isActive ?? true,
    metric: config?.metric ?? "visitors",
    direction: config?.direction ?? "below",
    windowHours: String(config?.windowHours ?? 168),
    goalId: rule?.goalId ?? "",
    currency: config?.currency ?? "",
    filters: config?.filters ?? {},
  };
}

/** The part of the config only metric rules have, without what the picked metric doesn't use. */
function metricConfig(v: AlertFormValues): Omit<AlertConfig, "target"> {
  return {
    metric: v.metric,
    direction: v.direction,
    threshold: v.threshold === "" ? undefined : Number(v.threshold),
    windowHours: Number(v.windowHours) as AlertWindow,
    currency:
      v.metric === "revenue" && v.currency.trim() ? v.currency : undefined,
    filters: v.filters,
  };
}

/** The rule as the server takes it. */
export function toAlertInput(v: AlertFormValues) {
  return {
    websiteId: v.websiteId,
    type: v.type,
    channel: v.channel,
    isActive: v.isActive,
    goalId:
      v.type === "metric" && isGoalMetric(v.metric) && v.goalId
        ? v.goalId
        : null,
    config: {
      ...(v.type === "metric"
        ? metricConfig(v)
        : {
            frequency: v.type === "digest" ? v.frequency : undefined,
            threshold:
              (v.type === "spike" || v.type === "zero_traffic") && v.threshold
                ? Number(v.threshold)
                : undefined,
          }),
      target: v.target,
      format: v.channel === "webhook" ? v.format : undefined,
    },
  };
}
