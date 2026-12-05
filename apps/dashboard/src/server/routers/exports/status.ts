import { ORPCError } from "@orpc/server";
import { z } from "zod";
import { requireWebsite } from "../../auth/website-access";
import { authedProcedure } from "../../orpc";

export const status = authedProcedure
  .input(z.object({ jobId: z.string().min(1) }))
  .handler(async ({ input, context }) => {
    const job = await context.queues.exports.getJob(input.jobId);
    const data = job?.data as
      | { userId?: string; websiteId?: string }
      | undefined;

    if (!job || !data?.websiteId || data.userId !== context.user.id) {
      throw new ORPCError("NOT_FOUND");
    }

    await requireWebsite(context, data.websiteId, "view");

    const state = await job.getState();

    return {
      state,
      // failedReason can carry ClickHouse/filesystem details; the worker logs it.
      error: state === "failed" ? "The export failed. Try again." : undefined,
      downloadUrl: state === "completed" ? `/api/exports/${job.id}` : undefined,
    };
  });
