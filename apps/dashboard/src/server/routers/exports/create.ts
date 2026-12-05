import { enqueue } from "@beacon/queue";
import { ORPCError } from "@orpc/server";
import { z } from "zod";
import { boundedRange } from "@/lib/schemas/analytics";
import { isRateLimited } from "../../auth/rate-limit";
import { requireWebsite } from "../../auth/website-access";
import { authedProcedure } from "../../orpc";

export const create = authedProcedure
  .input(
    boundedRange(
      z.object({
        websiteId: z.uuid(),
        from: z.iso.datetime(),
        to: z.iso.datetime(),
        format: z.enum(["csv", "json"]),
      }),
    ),
  )
  .handler(async ({ input, context }) => {
    await requireWebsite(context, input.websiteId, "view");

    // Each export is a full ClickHouse scan written to disk.
    if (
      await isRateLimited(context.redis, `export:${context.user.id}`, 10, 3600)
    ) {
      throw new ORPCError("TOO_MANY_REQUESTS", {
        message: "Too many exports. Try again later.",
      });
    }

    const job = await enqueue(
      context.queues,
      "exports",
      "export-website-report",
      {
        ...input,
        userId: context.user.id,
      },
    );

    return { jobId: job.id! };
  });
