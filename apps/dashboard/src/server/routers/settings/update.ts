import { systemSettings } from "@beacon/db-postgres";
import { settingsInputSchema } from "@/lib/schemas/settings";
import { superadminProcedure } from "../../orpc";

/**
 * Renaming the script or event path keeps the old name as a grace alias (while
 * acceptPreviousPaths is on) so pages with the old snippet keep reporting. The
 * table trigger NOTIFYs ingest, which swaps its routes without a restart.
 */
export const update = superadminProcedure
  .input(settingsInputSchema)
  .handler(async ({ input, context }) => {
    const [current] = await context.db.select().from(systemSettings);
    const renamed = (next: string, prev: string, alias: string | null) =>
      next === prev ? alias : prev;

    await context.db.update(systemSettings).set({
      ...input,
      previousTrackerScriptName: renamed(
        input.trackerScriptName,
        current!.trackerScriptName,
        current!.previousTrackerScriptName,
      ),
      previousIngestEventPath: renamed(
        input.ingestEventPath,
        current!.ingestEventPath,
        current!.previousIngestEventPath,
      ),
    });

    return { ok: true };
  });
