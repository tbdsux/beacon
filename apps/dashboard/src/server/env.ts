import { z } from "zod";

const schema = z.object({
  POSTGRES_URL: z.string().min(1),
  CLICKHOUSE_URL: z.url(),
  CLICKHOUSE_USER: z.string().default("default"),
  CLICKHOUSE_PASSWORD: z.string().default(""),
  REDIS_URL: z.string().min(1),
  /** The public URL; passkeys are bound to its hostname. A string, as in the worker, so a bad value breaks only passkeys. */
  APP_URL: z.string().default("http://localhost:3000"),
  AUTH_SECRET: z.string().min(16),
  COOKIE_SECURE: z.stringbool().default(true),
  TRUST_PROXY: z.stringbool().default(false),
  INGEST_PREFIX: z.string().default("/x"),
  INGEST_INTERNAL_URL: z.string().default("http://ingest:8080"),
});

export type Env = z.infer<typeof schema>;

let cached: Env | undefined;

export function env(): Env {
  cached ??= schema.parse(process.env);

  return cached;
}
