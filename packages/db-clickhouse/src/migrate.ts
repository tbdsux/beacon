import { createHash } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import type { ClickHouseClient } from "@clickhouse/client";

/**
 * Splits a migration file into statements on `;` at end of line.
 * shortcut: a `;` ending a line inside a string or comment would split wrongly; use a real SQL lexer if migrations ever need that.
 */
export function splitStatements(sql: string): string[] {
  return sql
    .split(/;\s*$/m)
    .map((s) => s.trim())
    .filter((s) => s.replace(/--.*$/gm, "").trim() !== "");
}

const sha256 = (text: string) =>
  createHash("sha256").update(text).digest("hex");

/** SHA-256 of a migration with CRLF line endings read as LF, so a Windows checkout matches. */
export function migrationChecksum(sql: string): string {
  return sha256(sql.replace(/\r\n/g, "\n"));
}

/**
 * Applies `*.sql` files in lexical order, tracking name + SHA-256 in `analytics._schema_migrations`.
 * It takes no lock of its own: run it while holding the Postgres migration lock (see infra/migrate).
 */
export async function migrateClickhouse(
  client: ClickHouseClient,
  migrationsDir: string,
): Promise<string[]> {
  await client.command({ query: "CREATE DATABASE IF NOT EXISTS analytics" });
  await client.command({
    query: `CREATE TABLE IF NOT EXISTS analytics._schema_migrations (
      name String, checksum String, applied_at DateTime DEFAULT now()
    ) ENGINE = MergeTree ORDER BY name`,
  });

  const rows = await client
    .query({
      query: "SELECT name, checksum FROM analytics._schema_migrations",
      format: "JSONEachRow",
    })
    .then((r) => r.json<{ name: string; checksum: string }>());
  const applied = new Map(rows.map((r) => [r.name, r.checksum]));
  const files = (await readdir(migrationsDir))
    .filter((f) => f.endsWith(".sql"))
    .sort();
  const newlyApplied: string[] = [];

  for (const name of files) {
    const sql = await readFile(join(migrationsDir, name), "utf8");
    const checksum = migrationChecksum(sql);
    const previous = applied.get(name);

    if (previous !== undefined) {
      // Rows recorded before CRLF normalization hold the raw-bytes hash.
      if (previous !== checksum && previous !== sha256(sql)) {
        throw new Error(
          `ClickHouse migration ${name} was modified after it was applied`,
        );
      }

      continue;
    }

    for (const statement of splitStatements(sql)) {
      await client.command({ query: statement });
    }

    await client.insert({
      table: "analytics._schema_migrations",
      values: [{ name, checksum }],
      format: "JSONEachRow",
    });
    newlyApplied.push(name);
  }

  return newlyApplied;
}
