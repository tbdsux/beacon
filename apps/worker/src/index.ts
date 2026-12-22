import { writeFile } from "node:fs/promises";
import { createClickhouse } from "@beacon/db-clickhouse";
import { createDb } from "@beacon/db-postgres";
import { createQueues, createRedisConnection } from "@beacon/queue";
import type { Worker } from "bullmq";
import type { WorkerDeps } from "./lib/deps";
import { env } from "./lib/env";
import { log } from "./lib/logger";
import { createExportsWorker } from "./queues/exports.worker";
import { createImportsWorker } from "./queues/imports.worker";
import { createMaintenanceWorker } from "./queues/maintenance.worker";
import { createNotificationsWorker } from "./queues/notifications.worker";

const { db, pool } = createDb(env.POSTGRES_URL, 5);
const connection = createRedisConnection(env.REDIS_URL);
const clickhouse = createClickhouse({
  url: env.CLICKHOUSE_URL,
  username: env.CLICKHOUSE_USER,
  password: env.CLICKHOUSE_PASSWORD,
  // Exports and retention mutations run far past the 30s default.
  requestTimeout: 600_000,
});
const queues = createQueues(connection);
const deps: WorkerDeps = { env, db, clickhouse, queues, connection };

const workers: Worker[] = [
  createMaintenanceWorker(deps),
  createExportsWorker(deps),
  createNotificationsWorker(deps),
  createImportsWorker(deps),
];

// Redis outages surface here; log them as JSON instead of BullMQ's console fallback.
for (const queue of Object.values(queues)) {
  queue.on("error", (err) =>
    log.error("queue error", { queue: queue.name, err: err.message }),
  );
}

for (const worker of workers) {
  worker.on("error", (err) =>
    log.error("worker error", { queue: worker.name, err: err.message }),
  );
  worker.on("failed", (job, err) =>
    log.error("job failed", {
      queue: worker.name,
      job: job?.name,
      id: job?.id,
      attempts: job?.attemptsMade,
      err: err.message,
    }),
  );
  worker.on("completed", (job, result) =>
    log.info("job completed", {
      queue: worker.name,
      job: job.name,
      id: job.id,
      result,
    }),
  );
}

// Repeatable schedules are upserted on every boot, so changed cron env vars take effect on restart.
const schedules = [
  [queues.maintenance, "prune-expired-sessions", env.SESSION_CLEANUP_CRON],
  [queues.maintenance, "enforce-clickhouse-retention", env.RETENTION_CRON],
  [queues.notifications, "dispatch-digests", env.DIGEST_CRON],
  [queues.notifications, "check-traffic-anomalies", env.ANOMALY_CRON],
  [queues.notifications, "check-vitals-regressions", env.ANOMALY_CRON],
  [queues.imports, "dispatch-search-console", env.SEARCH_CONSOLE_CRON],
] as const;

for (const [queue, name, pattern] of schedules) {
  await queue.upsertJobScheduler(
    name,
    { pattern, tz: "UTC" },
    { name, data: {} },
  );
}

log.info("worker started", {
  queues: workers.map((w) => w.name),
  concurrency: env.WORKER_CONCURRENCY,
});

// Docker's HEALTHCHECK fails once this file is 2 minutes old; it is touched only while Redis answers.
function beat() {
  connection
    .ping()
    .then(() => writeFile("/tmp/worker-heartbeat", ""))
    .catch((err: unknown) =>
      log.error("heartbeat failed", { err: String(err) }),
    );
}

beat();
const heartbeat = setInterval(beat, 30_000);

let stopping = false;

async function shutdown(signal: string) {
  if (stopping) {
    return;
  }

  stopping = true;
  clearInterval(heartbeat);
  log.info("worker stopping; finishing in-flight jobs", { signal });
  // Exit before Docker's 30s stop_grace_period SIGKILLs us; unfinished jobs are retried as stalled.
  setTimeout(() => {
    log.error("worker shutdown timed out");
    process.exit(1);
  }, 25_000).unref();

  // allSettled: a dead Redis must not skip closing Postgres and ClickHouse.
  const results = [
    ...(await Promise.allSettled(workers.map((w) => w.close()))),
    ...(await Promise.allSettled(Object.values(queues).map((q) => q.close()))),
    ...(await Promise.allSettled([
      connection.quit(),
      pool.end(),
      clickhouse.close(),
    ])),
  ];
  const errors = results.flatMap((r) =>
    r.status === "rejected" ? [String(r.reason)] : [],
  );

  if (errors.length > 0) {
    log.error("worker stopped with errors", { errors });
    process.exit(1);
  }

  log.info("worker stopped cleanly");
  process.exit(0);
}

process.on("SIGTERM", () => void shutdown("SIGTERM"));
process.on("SIGINT", () => void shutdown("SIGINT"));
