# @beacon/queue

The BullMQ queues and job definitions shared by the dashboard (which adds jobs) and the
[worker](../../apps/worker/README.md) (which runs them).

There are four queues: `maintenance`, `exports`, `notifications` and `imports`. Each job has a Zod schema
for its data in `src/jobs`, so adding and reading a job are both type-checked.

```ts
import { createQueues, createRedisConnection, enqueue } from "@beacon/queue";

const queues = createQueues(createRedisConnection(process.env.REDIS_URL!));
await enqueue(queues, "exports", "export-website-report", data);
```

In a worker, read the data with `parseJobData(queue, name, job.data)`.

Jobs are retried 5 times with exponential backoff. Completed jobs are kept for a day and failed
jobs for a week, both with a count cap, because Redis runs with `noeviction`.

## Adding a job

1. Add its name and data schema to the queue's file in `src/jobs`.
2. Handle it in the queue's worker in `apps/worker/src/queues`.
3. If it runs on a schedule, add it to the `schedules` list in `apps/worker/src/index.ts`.
