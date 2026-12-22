import { readdir, rm, stat } from "node:fs/promises";
import { join } from "node:path";
import {
  invites,
  sessions,
  systemSettings,
  websites,
} from "@beacon/db-postgres";
import { enqueue, parseJobData } from "@beacon/queue";
import { UnrecoverableError, Worker } from "bullmq";
import { lt } from "drizzle-orm";
import {
  expireImportDays,
  pruneImportFiles,
  removeOrphans,
} from "../imports/cleanup";
import type { WorkerDeps } from "../lib/deps";
import { log } from "../lib/logger";

const EXPORT_TTL_MS = 24 * 3600 * 1000;

/** Idempotent: deleting an already-deleted website's rows is a no-op mutation. */
async function deleteWebsiteAnalytics(
  { clickhouse }: WorkerDeps,
  websiteId: string,
) {
  for (const table of [
    "events",
    "web_vitals",
    "hourly_stats",
    "js_errors",
    "imported_stats",
    "search_stats",
  ]) {
    await clickhouse.command({
      query: `ALTER TABLE analytics.${table} DELETE WHERE website_id = {websiteId:UUID}`,
      query_params: { websiteId },
    });
  }

  return { websiteId };
}

async function pruneExpired(deps: WorkerDeps) {
  const { rowCount } = await deps.db
    .delete(sessions)
    .where(lt(sessions.expiresAt, new Date()));
  const expiredInvites = await deps.db
    .delete(invites)
    .where(lt(invites.expiresAt, new Date()));
  const entries = await readdir(deps.env.EXPORTS_DIR, {
    withFileTypes: true,
  }).catch(() => []);
  let exports = 0;

  for (const entry of entries.filter((e) => e.isFile())) {
    const file = join(deps.env.EXPORTS_DIR, entry.name);
    // A running export may rename its .part file between readdir and stat.
    const info = await stat(file).catch(() => null);

    if (info && Date.now() - info.mtimeMs > EXPORT_TTL_MS) {
      await rm(file, { force: true });
      exports++;
    }
  }

  return {
    sessions: rowCount ?? 0,
    invites: expiredInvites.rowCount ?? 0,
    exports,
    uploads: await pruneImportFiles(deps),
  };
}

/** Applies data_retention_days and removes analytics left behind by deleted websites. */
async function enforceRetention(deps: WorkerDeps) {
  const { db, clickhouse, queues } = deps;
  const [settings] = await db
    .select({ days: systemSettings.dataRetentionDays })
    .from(systemSettings);
  const days = settings?.days ?? 0;

  if (days > 0) {
    const tables = [
      ["events", "created_at"],
      ["web_vitals", "created_at"],
      ["hourly_stats", "bucket_hour"],
      ["js_errors", "created_at"],
      ["imported_stats", "date"],
      ["search_stats", "date"],
    ];

    for (const [table, column] of tables) {
      await clickhouse.command({
        query: `ALTER TABLE analytics.${table} DELETE WHERE ${column} < now() - INTERVAL {days:UInt32} DAY`,
        query_params: { days },
      });
    }

    await expireImportDays(deps, days);
  }

  // ClickHouse first: a site created after this read can't be mistaken for an orphan.
  const stored = await clickhouse
    .query({
      query: `SELECT toString(website_id) AS id FROM (
                SELECT website_id FROM analytics.events
                UNION DISTINCT SELECT website_id FROM analytics.web_vitals
                UNION DISTINCT SELECT website_id FROM analytics.hourly_stats
                UNION DISTINCT SELECT website_id FROM analytics.js_errors
                UNION DISTINCT SELECT website_id FROM analytics.imported_stats
                UNION DISTINCT SELECT website_id FROM analytics.search_stats)`,
      format: "JSONEachRow",
    })
    .then((r) => r.json<{ id: string }>());
  const known = new Set(
    (await db.select({ id: websites.id }).from(websites)).map((w) => w.id),
  );
  const orphans = stored.map((r) => r.id).filter((id) => !known.has(id));
  const today = new Date().toISOString().slice(0, 10);

  for (const websiteId of orphans) {
    // Dated id: a failed job kept by removeOnFail must not block tomorrow's retry.
    await enqueue(
      queues,
      "maintenance",
      "delete-website-analytics",
      { websiteId },
      { jobId: `delete-website-${websiteId}-${today}` },
    );
  }

  await removeOrphans(deps);

  return { retentionDays: days, orphans: orphans.length };
}

export function createMaintenanceWorker(deps: WorkerDeps) {
  return new Worker(
    "maintenance",
    async (job) => {
      switch (job.name) {
        case "prune-expired-sessions":
          parseJobData("maintenance", "prune-expired-sessions", job.data);

          return pruneExpired(deps);
        case "enforce-clickhouse-retention":
          parseJobData("maintenance", "enforce-clickhouse-retention", job.data);

          return enforceRetention(deps);
        case "delete-website-analytics": {
          const { websiteId } = parseJobData(
            "maintenance",
            "delete-website-analytics",
            job.data,
          );

          log.info("deleting website analytics", { websiteId });

          return deleteWebsiteAnalytics(deps, websiteId);
        }

        default:
          throw new UnrecoverableError(`Unknown maintenance job ${job.name}`);
      }
    },
    { connection: deps.connection, concurrency: 1 },
  );
}
