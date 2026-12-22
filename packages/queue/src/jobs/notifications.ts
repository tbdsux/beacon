import { z } from "zod";

export const notificationJobs = {
  /** Scheduled daily; enqueues one send-digest-email per due digest rule. */
  "dispatch-digests": z.object({}),
  "send-digest-email": z.object({ alertRuleId: z.uuid() }),
  "check-traffic-anomalies": z.object({}),
  /** Compares Web Vitals around recent deploys for each vitals_regression rule. */
  "check-vitals-regressions": z.object({}),
  /** Delivers one alert through the rule's channel (email or webhook). */
  "deliver-alert": z.object({
    alertRuleId: z.uuid(),
    // Clipped, not rejected: titles embed user-chosen website names.
    title: z.string().transform((s) => s.slice(0, 200)),
    message: z.string().max(4000),
  }),
};
