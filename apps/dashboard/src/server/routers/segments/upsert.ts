import { segments } from "@beacon/db-postgres";
import { ORPCError } from "@orpc/server";
import { and, eq } from "drizzle-orm";
import { segmentInputSchema } from "@/lib/schemas/segments";
import { requireWebsite } from "../../auth/website-access";
import { authedProcedure } from "../../orpc";

export const upsert = authedProcedure
  .input(segmentInputSchema)
  .handler(async ({ input, context }) => {
    await requireWebsite(context, input.websiteId, "manage");

    const { id, ...values } = input;

    if (!id) {
      const [row] = await context.db
        .insert(segments)
        .values(values)
        .returning();

      return row!;
    }

    const [row] = await context.db
      .update(segments)
      .set(values)
      .where(and(eq(segments.id, id), eq(segments.websiteId, input.websiteId)))
      .returning();

    if (!row) {
      throw new ORPCError("NOT_FOUND");
    }

    return row;
  });
