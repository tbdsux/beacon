import { segments } from "@beacon/db-postgres";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { requireWebsite } from "../../auth/website-access";
import { authedProcedure } from "../../orpc";

export const remove = authedProcedure
  .input(z.object({ id: z.uuid(), websiteId: z.uuid() }))
  .handler(async ({ input, context }) => {
    await requireWebsite(context, input.websiteId, "manage");
    await context.db
      .delete(segments)
      .where(
        and(eq(segments.id, input.id), eq(segments.websiteId, input.websiteId)),
      );

    return { ok: true };
  });
