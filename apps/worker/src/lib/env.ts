import { tmpdir } from "node:os";
import { join } from "node:path";
import { z } from "zod";

export const env = z
  .object({
    POSTGRES_URL: z.string().min(1),
    CLICKHOUSE_URL: z.url(),
    CLICKHOUSE_USER: z.string().default("default"),
    CLICKHOUSE_PASSWORD: z.string().default(""),
    REDIS_URL: z.string().min(1),
    /** Same value as the dashboard's; decrypts the SMTP password saved in Settings. */
    AUTH_SECRET: z.string().min(16),
    APP_URL: z.string().default("http://localhost:3000"),
    WORKER_CONCURRENCY: z.coerce.number().int().min(1).max(50).default(5),
    SESSION_CLEANUP_CRON: z.string().default("0 */6 * * *"),
    RETENTION_CRON: z.string().default("0 3 * * *"),
    DIGEST_CRON: z.string().default("0 8 * * *"),
    ANOMALY_CRON: z.string().default("*/15 * * * *"),
    SEARCH_CONSOLE_CRON: z.string().default("0 5 * * *"),
    EXPORTS_DIR: z.string().default(join(tmpdir(), "beacon-exports")),
  })
  .parse(process.env);

export type Env = typeof env;
