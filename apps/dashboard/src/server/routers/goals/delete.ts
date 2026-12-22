import { goals } from "@beacon/db-postgres";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { requireWebsite } from "../../auth/website-access";
import { authedProcedure } from "../../orpc";

/** Alert rules on the goal go with it (foreign key cascade). */
export const remove = authedProcedure
  .input(z.object({ id: z.uuid(), websiteId: z.uuid() }))
  .handler(async ({ input, context }) => {
    await requireWebsite(context, input.websiteId, "manage");
    await context.db
      .delete(goals)
      .where(and(eq(goals.id, input.id), eq(goals.websiteId, input.websiteId)));

    return { ok: true };
  });
