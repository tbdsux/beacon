import { alertConfigSchema, webhookUrlIssue } from "@beacon/shared";
import { z } from "zod";

export const alertInputSchema = z
  .object({
    id: z.uuid().optional(),
    websiteId: z.uuid(),
    type: z.enum(["digest", "spike", "zero_traffic", "vitals_regression"]),
    channel: z.enum(["email", "webhook"]),
    config: alertConfigSchema,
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
  });
