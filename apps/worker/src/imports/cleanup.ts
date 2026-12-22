import { readdir, rm, stat } from "node:fs/promises";
import { join } from "node:path";
import { addDays } from "@beacon/db-clickhouse";
import { imports, searchConsoleLinks } from "@beacon/db-postgres";
import { enqueue } from "@beacon/queue";
import { and, eq, gte, isNotNull, lt } from "drizzle-orm";
import type { WorkerDeps } from "../lib/deps";
import { uploadPath } from "./open";

/** How long a failed import can still be retried with its uploaded file or API key. */
const RETRY_MS = 7 * 24 * 3600 * 1000;

export async function deleteImportData(
  { clickhouse, env }: WorkerDeps,
  data: { websiteId: string; importId: string },
) {
  await clickhouse.command({
    query:
      "ALTER TABLE analytics.imported_stats DELETE WHERE website_id = {websiteId:UUID} AND import_id = {importId:UUID}",
    query_params: data,
  });
  await rm(uploadPath(env.EXPORTS_DIR, data.importId), { force: true });

  return data;
}

export async function deleteSearchData(
  { clickhouse }: WorkerDeps,
  data: { websiteId: string; linkId: string },
) {
  await clickhouse.command({
    query:
      "ALTER TABLE analytics.search_stats DELETE WHERE website_id = {websiteId:UUID} AND link_id = {linkId:UUID}",
    query_params: data,
  });

  return data;
}

/** Keeps the dates of completed imports in step with the days retention leaves in imported_stats. */
export async function expireImportDays({ db }: WorkerDeps, days: number) {
  const cutoff = new Date(Date.now() - days * 24 * 3600 * 1000);
  // Retention deletes a day whose midnight is before the cutoff.
  const firstKept = addDays(cutoff.toISOString().slice(0, 10), 1);
  const completed = eq(imports.status, "completed");

  await db
    .update(imports)
    .set({ startDate: null, endDate: null })
    .where(and(completed, lt(imports.endDate, firstKept)));
  await db
    .update(imports)
    .set({ startDate: firstKept })
    .where(
      and(
        completed,
        lt(imports.startDate, firstKept),
        gte(imports.endDate, firstKept),
      ),
    );
}

/** Drops uploads and API keys that no import needs any more. */
export async function pruneImportFiles({ db, env }: WorkerDeps) {
  const dir = join(env.EXPORTS_DIR, "imports");
  const files = await readdir(dir).catch(() => []);
  const known = new Set(
    (await db.select({ id: imports.id }).from(imports)).map((r) => r.id),
  );
  const old = new Date(Date.now() - RETRY_MS);
  // An upload has no import yet while it is being written.
  const abandoned = new Date(Date.now() - 3600 * 1000);
  let removed = 0;

  for (const name of files) {
    const file = join(dir, name);
    const info = await stat(file).catch(() => null);

    const limit = known.has(name.replace(/\.zip$/, "")) ? old : abandoned;

    if (info && info.mtime < limit) {
      await rm(file, { force: true });
      removed++;
    }
  }

  await db
    .update(imports)
    .set({ secretEncrypted: null })
    .where(
      and(
        eq(imports.status, "failed"),
        isNotNull(imports.secretEncrypted),
        lt(imports.finishedAt, old),
      ),
    );

  return removed;
}

/** Enqueues the deletion of rows whose import or property is gone, e.g. written by a job that was still running. */
export async function removeOrphans({ db, clickhouse, queues }: WorkerDeps) {
  // ClickHouse first: an import created after this read can't be mistaken for an orphan.
  const stored = async (table: string, id: string) => {
    const result = await clickhouse.query({
      query: `SELECT DISTINCT toString(website_id) AS websiteId, toString(${id}) AS id FROM analytics.${table}`,
      format: "JSONEachRow",
    });

    return result.json<{ websiteId: string; id: string }>();
  };

  const storedImports = await stored("imported_stats", "import_id");
  const storedLinks = await stored("search_stats", "link_id");
  const known = new Set(
    [
      ...(await db.select({ id: imports.id }).from(imports)),
      ...(await db
        .select({ id: searchConsoleLinks.id })
        .from(searchConsoleLinks)),
    ].map((r) => r.id),
  );

  for (const { websiteId, id } of storedImports.filter(
    (r) => !known.has(r.id),
  )) {
    await enqueue(queues, "imports", "delete-import-data", {
      websiteId,
      importId: id,
    });
  }

  for (const { websiteId, id } of storedLinks.filter((r) => !known.has(r.id))) {
    await enqueue(queues, "imports", "delete-search-data", {
      websiteId,
      linkId: id,
    });
  }
}
