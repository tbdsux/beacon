import { goals } from "@beacon/db-postgres";
import { ORPCError } from "@orpc/server";
import { and, eq } from "drizzle-orm";
import { goalInputSchema } from "@/lib/schemas/goals";
import { requireWebsite } from "../../auth/website-access";
import { authedProcedure } from "../../orpc";

export const upsert = authedProcedure
  .input(goalInputSchema)
  .handler(async ({ input, context }) => {
    await requireWebsite(context, input.websiteId, "manage");

    const { id, ...values } = input;

    if (!id) {
      const [row] = await context.db.insert(goals).values(values).returning();

      return row!;
    }

    const [row] = await context.db
      .update(goals)
      .set(values)
      .where(and(eq(goals.id, id), eq(goals.websiteId, input.websiteId)))
      .returning();

    if (!row) {
      throw new ORPCError("NOT_FOUND");
    }

    return row;
  });
