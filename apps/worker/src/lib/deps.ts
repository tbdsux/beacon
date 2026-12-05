import type { ClickHouseClient } from "@beacon/db-clickhouse";
import type { Db } from "@beacon/db-postgres";
import type { Queues } from "@beacon/queue";
import type { Redis } from "ioredis";
import type { Env } from "./env";

export interface WorkerDeps {
  env: Env;
  db: Db;
  clickhouse: ClickHouseClient;
  queues: Queues;
  connection: Redis;
}
