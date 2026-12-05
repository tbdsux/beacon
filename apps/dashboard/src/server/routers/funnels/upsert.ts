import { funnels } from "@beacon/db-postgres";
import { ORPCError } from "@orpc/server";
import { and, eq } from "drizzle-orm";
import { funnelInputSchema } from "@/lib/schemas/funnels";
import { requireWebsite } from "../../auth/website-access";
import { authedProcedure } from "../../orpc";

export const upsert = authedProcedure
  .input(funnelInputSchema)
  .handler(async ({ input, context }) => {
    await requireWebsite(context, input.websiteId, "manage");

    const { id, ...values } = input;

    if (!id) {
      const [row] = await context.db.insert(funnels).values(values).returning();

      return row!;
    }

    const [row] = await context.db
      .update(funnels)
      .set(values)
      .where(and(eq(funnels.id, id), eq(funnels.websiteId, input.websiteId)))
      .returning();

    if (!row) {
      throw new ORPCError("NOT_FOUND");
    }

    return row;
  });
