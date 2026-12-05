import { QUEUE_NAMES } from "@beacon/queue";
import { superadminProcedure } from "../../orpc";

export const queues = superadminProcedure.handler(({ context }) =>
  Promise.all(
    QUEUE_NAMES.map(async (name) => {
      const queue = context.queues[name];
      const [counts, workers, failed, schedulers] = await Promise.all([
        queue.getJobCounts(
          "waiting",
          "active",
          "completed",
          "failed",
          "delayed",
        ),
        queue.getWorkersCount(),
        queue.getFailed(0, 19),
        queue.getJobSchedulers(),
      ]);

      return {
        name,
        counts,
        workers,
        schedulers: schedulers.map((s) => ({
          name: s.name,
          pattern: s.pattern,
          next: s.next,
        })),
        failed: failed.map((job) => ({
          id: job.id!,
          name: job.name,
          reason: job.failedReason,
          attempts: job.attemptsMade,
          failedAt: job.finishedOn,
        })),
      };
    }),
  ),
);
