import { rm } from "node:fs/promises";
import { dayIn, getSearchDays } from "@beacon/db-clickhouse";
import {
  googleConnections,
  imports,
  searchConsoleLinks,
  systemSettings,
  withGoogle,
} from "@beacon/db-postgres";
import { enqueueSearchConsoleSync, parseJobData } from "@beacon/queue";
import { GoogleError } from "@beacon/shared/server";
import { DelayedError, UnrecoverableError, Worker, type Job } from "bullmq";
import { and, eq, inArray, isNotNull, sql } from "drizzle-orm";
import { deleteImportData, deleteSearchData } from "../imports/cleanup";
import { uploadPath, withReader } from "../imports/open";
import {
  ImportError,
  runSteps,
  SourceDownError,
  WaitError,
} from "../imports/reader";
import type { WorkerDeps } from "../lib/deps";
import { log } from "../lib/logger";
import { syncSearchStats, type SearchStore } from "../search-console/sync";

type ImportRecord = typeof imports.$inferSelect;

/** Rate limits come and go, daily quotas refill overnight; past this something else is wrong. */
const MAX_WAIT_MS = 3 * 24 * 3600 * 1000;
const MAX_ISSUES = 20;
const SETTLED_ELSEWHERE = { skipped: "deleted or already finished" };

/** How a failed attempt goes on: wait for quota, stop for good with a message, or retry with backoff. */
type Failure =
  | { kind: "wait"; ms: number }
  | { kind: "stop"; message: string }
  | { kind: "retry"; message: string };

export function classify(error: unknown): Failure {
  if (error instanceof WaitError) {
    return { kind: "wait", ms: error.ms };
  }

  if (error instanceof ImportError || error instanceof UnrecoverableError) {
    return { kind: "stop", message: error.message };
  }

  if (error instanceof GoogleError) {
    switch (error.kind) {
      case "quota":
        return { kind: "wait", ms: error.retryAfterMs };
      case "reconnect":
        return {
          kind: "stop",
          message:
            "Beacon's access to Google was revoked or has expired. Connect Google again, then retry.",
        };
      case "rejected":
        return { kind: "stop", message: error.message };
      case "temporary":
        return { kind: "retry", message: error.message };
    }
  }

  if (error instanceof SourceDownError) {
    return { kind: "retry", message: error.message };
  }

  // Anything else may name hosts or queries; the worker log has it.
  return {
    kind: "retry",
    message:
      "It kept failing. Retry to go on where it stopped; the worker log has the details.",
  };
}

/** Hands the job back to the queue without using up an attempt. */
async function postpone(
  job: Job,
  token: string | undefined,
  ms: number,
): Promise<never> {
  await job.moveToDelayed(Date.now() + ms, token);

  throw new DelayedError();
}

const isLastAttempt = (job: Job) =>
  job.attemptsMade + 1 >= (job.opts.attempts ?? 1);

async function failImport({ db }: WorkerDeps, id: string, message: string) {
  await db
    .update(imports)
    .set({
      status: "failed",
      error: message,
      resumeAt: null,
      finishedAt: new Date(),
    })
    .where(
      and(eq(imports.id, id), inArray(imports.status, ["pending", "running"])),
    );
}

async function runImport(
  deps: WorkerDeps,
  job: Job,
  token: string | undefined,
  shouldPause: () => boolean,
) {
  const { db, clickhouse } = deps;
  const { importId } = parseJobData("imports", "run-import", job.data);
  const [row] = await db
    .update(imports)
    .set({
      status: "running",
      startedAt: sql`coalesce(${imports.startedAt}, now())`,
      resumeAt: null,
      error: null,
    })
    .where(
      and(
        eq(imports.id, importId),
        inArray(imports.status, ["pending", "running"]),
      ),
    )
    .returning();

  if (!row) {
    return SETTLED_ELSEWHERE;
  }

  try {
    const outcome = await readImport(deps, row, shouldPause);

    if (outcome === "deleted") {
      await deleteImportData(deps, { websiteId: row.websiteId, importId });

      return SETTLED_ELSEWHERE;
    }

    if (outcome === "done") {
      const result = await clickhouse.query({
        query: `SELECT count() AS rows, toString(min(date)) AS first, toString(max(date)) AS last
                FROM analytics.imported_stats
                WHERE website_id = {websiteId:UUID} AND import_id = {importId:UUID} AND dimension = ''`,
        query_params: { websiteId: row.websiteId, importId },
        format: "JSONEachRow",
      });
      const [found] = await result.json<{
        rows: number;
        first: string;
        last: string;
      }>();

      if (!found || found.rows === 0) {
        throw new ImportError(
          "Nothing was imported: the source has no usable days of data.",
        );
      }

      await db
        .update(imports)
        .set({
          status: "completed",
          progress: 100,
          startDate: found.first,
          endDate: found.last,
          secretEncrypted: null,
          finishedAt: new Date(),
        })
        .where(eq(imports.id, importId));
      await rm(uploadPath(deps.env.EXPORTS_DIR, importId), { force: true });

      return { importId, first: found.first, last: found.last };
    }
  } catch (error) {
    const failure = classify(error);

    if (failure.kind === "wait") {
      const startedAt = row.startedAt?.getTime() ?? Date.now();

      if (Date.now() - startedAt < MAX_WAIT_MS) {
        await db
          .update(imports)
          .set({ resumeAt: new Date(Date.now() + failure.ms) })
          .where(eq(imports.id, importId));

        return postpone(job, token, failure.ms);
      }

      await failImport(
        deps,
        importId,
        "The source's quota kept blocking the import for days. Retry to go on where it stopped.",
      );

      throw new UnrecoverableError("Quota wait limit reached");
    }

    if (failure.kind === "stop" || isLastAttempt(job)) {
      await failImport(deps, importId, failure.message);

      throw new UnrecoverableError(String(error));
    }

    throw error;
  }

  // Paused: the worker is stopping. The next one picks the import up right away.
  return postpone(job, token, 1000);
}

async function readImport(
  deps: WorkerDeps,
  row: ImportRecord,
  shouldPause: () => boolean,
) {
  const { db, clickhouse } = deps;
  const ids = { websiteId: row.websiteId, importId: row.id };
  const website = await db.query.websites.findFirst({
    where: (w) => eq(w.id, row.websiteId),
  });

  if (!website) {
    return "deleted" as const;
  }

  return withReader(deps, row, website, (reader) =>
    runSteps(
      reader,
      {
        cursor: row.cursor,
        clearFrom: async (step) => {
          await clickhouse.command({
            query:
              "DELETE FROM analytics.imported_stats WHERE website_id = {websiteId:UUID} AND import_id = {importId:UUID} AND step >= {step:UInt32}",
            query_params: { ...ids, step },
          });
        },
        insert: async (step, rows) => {
          await clickhouse.insert({
            table: "analytics.imported_stats",
            format: "JSONEachRow",
            values: rows.map((r) => ({
              ...r,
              website_id: row.websiteId,
              import_id: row.id,
              step,
            })),
          });
        },
        finishStep: async (step, tally) => {
          const updated = await db
            .update(imports)
            .set({
              cursor: step + 1,
              // 100 is for a finished import.
              progress: Math.min(
                99,
                Math.floor(((step + 1) / reader.steps) * 100),
              ),
              rowsImported: sql`${imports.rowsImported} + ${tally.rows}`,
              rowsSkipped: sql`${imports.rowsSkipped} + ${tally.skipped}`,
              ...(tally.issues.length > 0 && {
                issues: await addIssues(deps, row.id, tally.issues),
              }),
            })
            .where(eq(imports.id, row.id))
            .returning({ id: imports.id });

          return updated.length > 0;
        },
      },
      shouldPause,
    ),
  );
}

/** The stored issues plus new ones, without repeats and only the first few. */
async function addIssues({ db }: WorkerDeps, id: string, issues: string[]) {
  const [row] = await db
    .select({ issues: imports.issues })
    .from(imports)
    .where(eq(imports.id, id));

  return [...new Set([...(row?.issues ?? []), ...issues])].slice(0, MAX_ISSUES);
}

async function dispatchSearchConsole({ db, queues }: WorkerDeps) {
  const links = await db
    .select({ id: searchConsoleLinks.id })
    .from(searchConsoleLinks)
    .innerJoin(
      googleConnections,
      and(
        eq(googleConnections.websiteId, searchConsoleLinks.websiteId),
        eq(googleConnections.service, "search_console"),
        eq(googleConnections.needsReconnect, false),
      ),
    );

  for (const { id } of links) {
    await enqueueSearchConsoleSync(queues, id);
  }

  return { websites: links.length };
}

async function syncSearchConsole(
  deps: WorkerDeps,
  job: Job,
  token: string | undefined,
  shouldPause: () => boolean,
) {
  const { db, clickhouse } = deps;
  const { linkId } = parseJobData("imports", "sync-search-console", job.data);
  const update = (set: Partial<typeof searchConsoleLinks.$inferInsert>) =>
    db
      .update(searchConsoleLinks)
      .set(set)
      .where(eq(searchConsoleLinks.id, linkId))
      .returning();
  const [link] = await update({ progress: 0, resumeAt: null });

  if (!link) {
    return SETTLED_ELSEWHERE;
  }

  const ids = { websiteId: link.websiteId, linkId };

  try {
    const [settings] = await db
      .select({ days: systemSettings.dataRetentionDays })
      .from(systemSettings);
    const store: SearchStore = {
      days: () => getSearchDays(clickhouse, ids),
      insert: async (rows) => {
        await clickhouse.insert({
          table: "analytics.search_stats",
          format: "JSONEachRow",
          values: rows.map((r) => ({
            ...r,
            synced_at: r.synced_at.getTime(),
          })),
        });
      },
      deleteOlder: async (date, syncedAt) => {
        await clickhouse.command({
          query: `DELETE FROM analytics.search_stats
                    WHERE website_id = {websiteId:UUID} AND link_id = {linkId:UUID}
                      AND date = {date:Date} AND synced_at < {syncedAt:DateTime64(3, 'UTC')}`,
          query_params: { ...ids, date, syncedAt },
        });
      },
      progress: async (progress) => (await update({ progress })).length > 0,
    };
    const outcome = await withGoogle(
      { db, authSecret: deps.env.AUTH_SECRET },
      link.websiteId,
      "search_console",
      (api) =>
        syncSearchStats(
          api,
          store,
          {
            ...ids,
            siteUrl: link.siteUrl,
            today: dayIn("America/Los_Angeles", Date.now()),
            retentionDays: settings?.days ?? 0,
          },
          shouldPause,
        ),
    );

    if (outcome === "deleted") {
      return await deleteSearchData(deps, ids);
    }

    if (outcome === "done") {
      await update({ progress: null, error: null, lastSyncedAt: new Date() });

      return ids;
    }
  } catch (error) {
    const failure = classify(error);

    // Tomorrow's sync starts over, so waiting for quota longer than a day has no use.
    if (
      failure.kind === "wait" &&
      Date.now() - job.timestamp < 24 * 3600 * 1000
    ) {
      await update({ resumeAt: new Date(Date.now() + failure.ms) });

      return postpone(job, token, failure.ms);
    }

    if (failure.kind !== "retry" || isLastAttempt(job)) {
      await update({
        progress: null,
        resumeAt: null,
        error:
          failure.kind === "wait"
            ? "Google's quota is used up. The next daily sync goes on where this one stopped."
            : error instanceof GoogleError && error.kind === "reconnect"
              ? // The connection itself says so, next to the button that fixes it.
                null
              : failure.message,
      });

      throw new UnrecoverableError(String(error));
    }

    throw error;
  }

  return postpone(job, token, 1000);
}

/** A job that stalled too often fails without running, so what it was for would look busy for ever. */
export async function settleInterrupted(
  deps: WorkerDeps,
  job: Pick<Job, "name" | "data">,
) {
  if (job.name === "run-import") {
    const { importId } = parseJobData("imports", "run-import", job.data);

    await failImport(
      deps,
      importId,
      "The import was interrupted too often. Retry to go on where it stopped.",
    );
  }

  if (job.name === "sync-search-console") {
    const { linkId } = parseJobData("imports", "sync-search-console", job.data);

    await deps.db
      .update(searchConsoleLinks)
      .set({
        progress: null,
        resumeAt: null,
        error:
          "Reading was interrupted too often. The next sync goes on where this one stopped.",
      })
      .where(
        and(
          eq(searchConsoleLinks.id, linkId),
          // Null when the sync failed on its own and said why.
          isNotNull(searchConsoleLinks.progress),
        ),
      );
  }
}

/** Imports from other tools and the daily Search Console sync. */
export function createImportsWorker(deps: WorkerDeps) {
  const worker: Worker = new Worker(
    "imports",
    async (job, token, signal) => {
      // An import can run for an hour; when the worker is told to stop it pauses between steps.
      const shouldPause = () =>
        worker.closing !== undefined || signal?.aborted === true;

      switch (job.name) {
        case "run-import":
          return runImport(deps, job, token, shouldPause);
        case "sync-search-console":
          return syncSearchConsole(deps, job, token, shouldPause);
        case "dispatch-search-console":
          parseJobData("imports", "dispatch-search-console", job.data);

          return dispatchSearchConsole(deps);
        case "delete-import-data":
          return deleteImportData(
            deps,
            parseJobData("imports", "delete-import-data", job.data),
          );
        case "delete-search-data":
          return deleteSearchData(
            deps,
            parseJobData("imports", "delete-search-data", job.data),
          );
        default:
          throw new UnrecoverableError(`Unknown imports job ${job.name}`);
      }
    },
    // A crash or a deploy may interrupt a long import more than once.
    { connection: deps.connection, concurrency: 3, maxStalledCount: 5 },
  );

  // After a Redis outage another worker may take the job over; two would write the same rows twice.
  worker.on("lockRenewalFailed", (jobIds) => {
    for (const id of jobIds) {
      worker.cancelJob(id);
    }
  });

  worker.on("failed", (job) => {
    if (job?.finishedOn) {
      settleInterrupted(deps, job).catch((err: unknown) =>
        log.error("could not mark job as failed", {
          job: job.name,
          err: String(err),
        }),
      );
    }
  });

  return worker;
}
