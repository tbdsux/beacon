import { imports } from "@beacon/db-postgres";
import { enqueue } from "@beacon/queue";
import { eq } from "drizzle-orm";
import { importIdSchema } from "@/lib/schemas/imports";
import { requireImport } from "../../auth/import-access";
import { authedProcedure } from "../../orpc";

/** The import leaves the dashboard now; the worker deletes its rows and stops it if it still runs. */
export const remove = authedProcedure
  .input(importIdSchema)
  .handler(async ({ input, context }) => {
    const { websiteId } = await requireImport(context, input.importId);

    await context.db.delete(imports).where(eq(imports.id, input.importId));

    try {
      await enqueue(context.queues, "imports", "delete-import-data", {
        websiteId,
        importId: input.importId,
      });
    } catch (error) {
      // The retention job also removes rows of imports that no longer exist.
      console.error("failed to enqueue import deletion", error);
    }

    return { ok: true };
  });
