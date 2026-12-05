import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import pg from "pg";

// Arbitrary constant shared by every migrate container so concurrent deploys serialize.
const MIGRATION_LOCK_ID = 7_302_451;

/**
 * Applies Drizzle migrations under a Postgres advisory lock. `whileLocked` runs before the lock
 * is released, so other migrations (ClickHouse) serialize across concurrent deploys too.
 */
export async function migratePostgres(
  connectionString: string,
  migrationsFolder: string,
  whileLocked?: () => Promise<void>,
): Promise<void> {
  // Covers the advisory lock and DDL table locks: fail the deploy instead of hanging forever.
  const client = new pg.Client({ connectionString, lock_timeout: 300_000 });

  await client.connect();

  try {
    await client.query("SELECT pg_advisory_lock($1)", [MIGRATION_LOCK_ID]);
    await migrate(drizzle({ client }), { migrationsFolder });
    await whileLocked?.();
  } finally {
    await client.end();
  }
}
