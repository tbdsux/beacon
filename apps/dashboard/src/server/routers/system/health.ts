import { sql } from "drizzle-orm";
import { env } from "../../env";
import { superadminProcedure } from "../../orpc";

interface IngestWriterStats {
  queued: number;
  capacity: number;
  accepted: number;
  dropped: number;
  flushed: number;
  flushErrors: number;
  lastFlushUnix: number;
}

export interface IngestMetrics {
  uptimeSeconds: number;
  cacheLoaded: boolean;
  websites: number;
  events: IngestWriterStats;
  webVitals: IngestWriterStats;
  /** Missing while an older ingest service is still running. */
  jsErrors?: IngestWriterStats;
}

async function ingestMetrics(): Promise<IngestMetrics | null> {
  try {
    const res = await fetch(`${env().INGEST_INTERNAL_URL}/metrics`, {
      signal: AbortSignal.timeout(2000),
    });

    return res.ok ? ((await res.json()) as IngestMetrics) : null;
  } catch {
    return null;
  }
}

export const health = superadminProcedure.handler(async ({ context }) => {
  const [tables, ingest, redisInfo, pgSize] = await Promise.all([
    context.clickhouse
      .query({
        query: `SELECT table, sum(rows) AS rows, sum(bytes_on_disk) AS bytes
                FROM system.parts WHERE database = 'analytics' AND active GROUP BY table ORDER BY table`,
        format: "JSONEachRow",
      })
      .then((r) => r.json<{ table: string; rows: number; bytes: number }>()),
    ingestMetrics(),
    context.redis.info("memory"),
    context.db.execute<{ bytes: string }>(
      sql`SELECT pg_database_size(current_database()) AS bytes`,
    ),
  ]);

  return {
    clickhouse: tables,
    ingest,
    redis: {
      usedMemory: /used_memory_human:(\S+)/.exec(redisInfo)?.[1] ?? "?",
      policy: /maxmemory_policy:(\S+)/.exec(redisInfo)?.[1] ?? "?",
    },
    postgresBytes: Number(pgSize.rows[0]?.bytes ?? 0),
  };
});
