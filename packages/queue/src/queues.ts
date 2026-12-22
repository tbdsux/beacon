import {
  Queue,
  UnrecoverableError,
  type DefaultJobOptions,
  type JobsOptions,
} from "bullmq";
import type { Redis } from "ioredis";
import type { z } from "zod";
import {
  JOB_SCHEMAS,
  type JobData,
  type JobName,
  type QueueName,
} from "./jobs";

const defaultJobOptions: DefaultJobOptions = {
  attempts: 5,
  backoff: { type: "exponential", delay: 10_000 },
  removeOnComplete: { age: 24 * 3600, count: 1000 },
  // Redis runs with noeviction, so failed jobs need a count cap too.
  removeOnFail: { age: 7 * 24 * 3600, count: 5000 },
};

export type Queues = { [Q in QueueName]: Queue };

export const QUEUE_NAMES = Object.keys(JOB_SCHEMAS) as QueueName[];

export function createQueues(connection: Redis): Queues {
  return {
    maintenance: new Queue("maintenance", { connection, defaultJobOptions }),
    exports: new Queue("exports", { connection, defaultJobOptions }),
    notifications: new Queue("notifications", {
      connection,
      defaultJobOptions,
    }),
    imports: new Queue("imports", { connection, defaultJobOptions }),
  };
}

function schemaFor(queue: QueueName, name: string): z.ZodType | undefined {
  const schemas: Record<string, z.ZodType> = JOB_SCHEMAS[queue];

  // hasOwn: job names come from Redis, and "constructor" must not resolve to Object.prototype's.
  return Object.hasOwn(schemas, name) ? schemas[name] : undefined;
}

/** Validates the payload against the job's Zod schema before it reaches Redis. */
export async function enqueue<Q extends QueueName, N extends JobName<Q>>(
  queues: Queues,
  queue: Q,
  name: N,
  data: JobData<Q, N>,
  opts?: JobsOptions,
) {
  const schema = schemaFor(queue, name);

  if (!schema) {
    throw new Error(`Unknown job ${queue}/${name}`);
  }

  return queues[queue].add(name, schema.parse(data), opts);
}

/** One sync per property at a time: BullMQ ignores the add while a job with this id is still there. */
export function enqueueSearchConsoleSync(queues: Queues, linkId: string) {
  return enqueue(
    queues,
    "imports",
    "sync-search-console",
    { linkId },
    {
      jobId: `search-console-${linkId}`,
      removeOnComplete: true,
      removeOnFail: true,
    },
  );
}

/** For worker processors: unknown names or invalid payloads fail without retries. */
export function parseJobData<Q extends QueueName, N extends JobName<Q>>(
  queue: Q,
  name: N,
  data: unknown,
): JobData<Q, N> {
  const result = schemaFor(queue, name)?.safeParse(data);

  if (!result?.success) {
    throw new UnrecoverableError(`Invalid payload for ${queue}/${name}`);
  }

  return result.data as JobData<Q, N>;
}
