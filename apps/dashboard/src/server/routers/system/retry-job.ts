import { QUEUE_NAMES } from "@beacon/queue";
import { ORPCError } from "@orpc/server";
import { z } from "zod";
import { superadminProcedure } from "../../orpc";

export const retryJob = superadminProcedure
  .input(
    z.object({
      queue: z.enum(QUEUE_NAMES as [string, ...string[]]),
      jobId: z.string().min(1),
    }),
  )
  .handler(async ({ input, context }) => {
    const job = await context.queues[
      input.queue as keyof typeof context.queues
    ].getJob(input.jobId);

    if (!job) {
      throw new ORPCError("NOT_FOUND");
    }

    if (!(await job.isFailed())) {
      throw new ORPCError("BAD_REQUEST", {
        message: "Only failed jobs can be retried",
      });
    }

    await job.retry("failed");

    return { ok: true };
  });
