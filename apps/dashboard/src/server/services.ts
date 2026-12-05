import { createClickhouse } from "@beacon/db-clickhouse";
import { createDb } from "@beacon/db-postgres";
import { createQueues, createRedisConnection } from "@beacon/queue";
import { env } from "./env";

function create() {
  const e = env();
  const { db, pool } = createDb(e.POSTGRES_URL);
  const redis = createRedisConnection(e.REDIS_URL);

  return {
    db,
    pool,
    redis,
    queues: createQueues(redis),
    clickhouse: createClickhouse({
      url: e.CLICKHOUSE_URL,
      username: e.CLICKHOUSE_USER,
      password: e.CLICKHOUSE_PASSWORD,
    }),
  };
}

export type Services = ReturnType<typeof create>;

let services: Services | undefined;

/** Process-wide clients, created on first use. */
export function getServices(): Services {
  services ??= create();

  return services;
}
