import { apiKeys } from "@beacon/db-postgres";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { authedProcedure } from "../../orpc";

/** Deleting the row also NOTIFYs the ingest service, which drops the key immediately. */
export const revoke = authedProcedure
  .input(z.object({ id: z.uuid() }))
  .handler(async ({ input, context }) => {
    await context.db
      .delete(apiKeys)
      .where(
        and(eq(apiKeys.id, input.id), eq(apiKeys.userId, context.user.id)),
      );

    return { ok: true };
  });
