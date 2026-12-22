import { imports } from "@beacon/db-postgres";
import { desc, eq } from "drizzle-orm";
import { websiteIdSchema } from "@/lib/schemas/websites";
import { requireWebsite } from "../../auth/website-access";
import { authedProcedure } from "../../orpc";

/** Newest first. The saved API key stays on the server. */
export const list = authedProcedure
  .input(websiteIdSchema)
  .handler(async ({ input, context }) => {
    await requireWebsite(context, input.websiteId, "manage");

    return context.db
      .select({
        id: imports.id,
        source: imports.source,
        label: imports.label,
        status: imports.status,
        progress: imports.progress,
        resumeAt: imports.resumeAt,
        error: imports.error,
        rowsImported: imports.rowsImported,
        rowsSkipped: imports.rowsSkipped,
        issues: imports.issues,
        startDate: imports.startDate,
        endDate: imports.endDate,
        createdAt: imports.createdAt,
      })
      .from(imports)
      .where(eq(imports.websiteId, input.websiteId))
      .orderBy(desc(imports.createdAt));
  });
