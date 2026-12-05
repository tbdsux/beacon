import { alertRules } from "@beacon/db-postgres";
import { ORPCError } from "@orpc/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { requireWebsite } from "../../auth/website-access";
import { authedProcedure } from "../../orpc";

export const remove = authedProcedure
  .input(z.object({ id: z.uuid() }))
  .handler(async ({ input, context }) => {
    const rule = await context.db.query.alertRules.findFirst({
      where: eq(alertRules.id, input.id),
    });

    if (!rule) {
      throw new ORPCError("NOT_FOUND");
    }

    await requireWebsite(context, rule.websiteId, "manage");
    await context.db.delete(alertRules).where(eq(alertRules.id, input.id));

    return { ok: true };
  });
