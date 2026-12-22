import { imports } from "@beacon/db-postgres";
import { ORPCError } from "@orpc/server";
import { and, eq } from "drizzle-orm";
import { importIdSchema } from "@/lib/schemas/imports";
import { requireImport } from "../../auth/import-access";
import { restartImport } from "../../imports";
import { authedProcedure } from "../../orpc";
import { hasPgCode } from "../../pg-error";

export const retry = authedProcedure
  .input(importIdSchema)
  .handler(async ({ input, context }) => {
    await requireImport(context, input.importId);

    // Only a failed import changes, so a double click cannot start two jobs.
    const restarted = await context.db
      .update(imports)
      .set({
        status: "pending",
        error: null,
        startedAt: null,
        finishedAt: null,
      })
      .where(and(eq(imports.id, input.importId), eq(imports.status, "failed")))
      .returning({ id: imports.id })
      .catch((error: unknown) => {
        if (hasPgCode(error, "23505")) {
          throw new ORPCError("CONFLICT", {
            message: "Another import is running for this website",
          });
        }

        throw error;
      });

    if (restarted.length > 0) {
      await restartImport(context, input.importId);
    }

    return { ok: true };
  });
