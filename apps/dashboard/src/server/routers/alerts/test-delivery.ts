import { alertRules } from "@beacon/db-postgres";
import { enqueue } from "@beacon/queue";
import { webhookUrlIssue } from "@beacon/shared";
import { ORPCError } from "@orpc/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { isRateLimited } from "../../auth/rate-limit";
import { requireWebsite } from "../../auth/website-access";
import { EMAIL_DISABLED_MESSAGE, emailEnabled } from "../../email";
import { authedProcedure } from "../../orpc";

/** Queues a test message through the rule's channel; the worker delivers it. */
export const testDelivery = authedProcedure
  .input(z.object({ id: z.uuid() }))
  .handler(async ({ input, context }) => {
    const rule = await context.db.query.alertRules.findFirst({
      where: eq(alertRules.id, input.id),
    });

    if (!rule) {
      throw new ORPCError("NOT_FOUND");
    }

    const { website } = await requireWebsite(context, rule.websiteId, "manage");

    // Each test makes the worker send a request; don't let it become a request cannon.
    if (
      await isRateLimited(
        context.redis,
        `alert-test:${context.user.id}`,
        10,
        900,
      )
    ) {
      throw new ORPCError("TOO_MANY_REQUESTS", {
        message: "Too many test messages. Try again later.",
      });
    }

    if (rule.channel === "email" && !(await emailEnabled(context.db))) {
      throw new ORPCError("BAD_REQUEST", { message: EMAIL_DISABLED_MESSAGE });
    }

    // Rules saved before webhook targets were validated may still point inside the network.
    const issue =
      rule.channel === "webhook" ? webhookUrlIssue(rule.config.target) : null;

    if (issue) {
      throw new ORPCError("BAD_REQUEST", { message: issue });
    }

    const job = await enqueue(
      context.queues,
      "notifications",
      "deliver-alert",
      {
        alertRuleId: rule.id,
        title: `Test alert for ${website.name}`,
        message: "If you can read this, Beacon alert delivery works.",
      },
    );

    return { jobId: job.id! };
  });
