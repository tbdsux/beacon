// One-shot migrate container entrypoint: Postgres (Drizzle) then ClickHouse (checksummed SQL).
import { resolve } from "node:path";
import { createClickhouse, migrateClickhouse } from "@beacon/db-clickhouse";
import { migratePostgres } from "@beacon/db-postgres";

function requireEnv(name: string): string {
  const value = process.env[name];

  if (!value) {
    throw new Error(`${name} is required`);
  }

  return value;
}

const root = resolve(
  process.env.MIGRATIONS_ROOT ?? resolve(import.meta.dirname, "../.."),
);

// ClickHouse has no locks of its own, so it migrates inside the Postgres advisory lock.
await migratePostgres(
  requireEnv("POSTGRES_URL"),
  resolve(root, "packages/db-postgres/migrations"),
  async () => {
    console.log("postgres: up to date");

    const clickhouse = createClickhouse({
      url: requireEnv("CLICKHOUSE_URL"),
      username: process.env.CLICKHOUSE_USER,
      password: process.env.CLICKHOUSE_PASSWORD,
    });

    try {
      const applied = await migrateClickhouse(
        clickhouse,
        resolve(root, "infra/clickhouse/migrations"),
      );

      console.log(
        `clickhouse: applied ${applied.length} migration(s)`,
        applied,
      );
    } finally {
      await clickhouse.close();
    }
  },
);
