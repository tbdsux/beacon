import { imports, type Db } from "@beacon/db-postgres";
import { enqueue, type Queues } from "@beacon/queue";
import { ORPCError } from "@orpc/server";
import { eq } from "drizzle-orm";
import { hasPgCode } from "./pg-error";

/** Reads of a whole history hit the source's quota and this server's disk. */
export const IMPORTS_PER_HOUR = 20;

/**
 * A blip should not end an import that has run for an hour, so it gets more tries than other jobs.
 * One job per import, removed when it ends: two at once would write the same rows twice.
 */
const enqueueImport = (queues: Queues, importId: string) =>
  enqueue(
    queues,
    "imports",
    "run-import",
    { importId },
    {
      attempts: 10,
      jobId: `import-${importId}`,
      removeOnComplete: true,
      removeOnFail: true,
    },
  );

/** Saves the import and hands it to the worker. A website runs one import at a time. */
export async function startImport(
  { db, queues }: { db: Db; queues: Queues },
  values: typeof imports.$inferInsert,
): Promise<{ id: string }> {
  let id: string;

  try {
    const [row] = await db
      .insert(imports)
      .values(values)
      .returning({ id: imports.id });

    id = row!.id;
  } catch (error) {
    if (hasPgCode(error, "23505")) {
      throw new ORPCError("CONFLICT", {
        message: "An import is already running for this website",
      });
    }

    throw error;
  }

  try {
    await enqueueImport(queues, id);
  } catch (error) {
    // Without a job the row would block the website's next import.
    await db.delete(imports).where(eq(imports.id, id));

    throw error;
  }

  return { id };
}

/** Puts a failed import back in the queue; the worker goes on after its last finished step. */
export async function restartImport(
  { db, queues }: { db: Db; queues: Queues },
  id: string,
) {
  await enqueueImport(queues, id).catch(async (error: unknown) => {
    await db
      .update(imports)
      .set({ status: "failed", finishedAt: new Date() })
      .where(eq(imports.id, id));

    throw error;
  });
}
