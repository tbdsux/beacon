import { drizzle } from "drizzle-orm/node-postgres";
import pg from "pg";
import * as schema from "./schema";

export function createDb(connectionString: string, max = 10) {
  const pool = new pg.Pool({
    connectionString,
    max,
    // Fail fast instead of hanging requests and jobs when Postgres is unreachable or stuck.
    connectionTimeoutMillis: 10_000,
    idleTimeoutMillis: 30_000,
    statement_timeout: 60_000,
  });

  // An idle client losing its connection emits "error" on the pool; unhandled, that crashes the
  // process. The pool already dropped the client, so logging is enough.
  pool.on("error", (err) => {
    console.error("postgres: idle client error", err);
  });

  const db = drizzle({ client: pool, schema, casing: "snake_case" });

  return { db, pool };
}

export type Db = ReturnType<typeof createDb>["db"];
