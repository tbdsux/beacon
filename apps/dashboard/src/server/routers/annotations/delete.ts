import { annotations } from "@beacon/db-postgres";
import { ORPCError } from "@orpc/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { requireWebsite } from "../../auth/website-access";
import { authedProcedure } from "../../orpc";

export const remove = authedProcedure
  .input(z.object({ id: z.uuid() }))
  .handler(async ({ input, context }) => {
    const row = await context.db.query.annotations.findFirst({
      where: eq(annotations.id, input.id),
    });

    if (!row) {
      throw new ORPCError("NOT_FOUND");
    }

    await requireWebsite(context, row.websiteId, "manage");
    await context.db.delete(annotations).where(eq(annotations.id, input.id));

    return { ok: true };
  });
