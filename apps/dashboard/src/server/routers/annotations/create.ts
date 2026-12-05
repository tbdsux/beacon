import { annotations } from "@beacon/db-postgres";
import { annotationInputSchema } from "@/lib/schemas/annotations";
import { requireWebsite } from "../../auth/website-access";
import { authedProcedure } from "../../orpc";

export const create = authedProcedure
  .input(annotationInputSchema)
  .handler(async ({ input, context }) => {
    await requireWebsite(context, input.websiteId, "manage");

    const [row] = await context.db
      .insert(annotations)
      .values({
        ...input,
        occurredAt: input.occurredAt ? new Date(input.occurredAt) : new Date(),
        createdBy: context.user.id,
      })
      .returning();

    return row!;
  });
