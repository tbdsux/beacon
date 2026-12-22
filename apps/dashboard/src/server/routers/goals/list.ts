import { goals } from "@beacon/db-postgres";
import { asc, eq } from "drizzle-orm";
import { websiteIdSchema } from "@/lib/schemas/websites";
import { requireWebsite } from "../../auth/website-access";
import { authedProcedure } from "../../orpc";

/** Members only: share links do not expose goals. */
export const list = authedProcedure
  .input(websiteIdSchema)
  .handler(async ({ input, context }) => {
    await requireWebsite(context, input.websiteId, "view");

    return context.db
      .select()
      .from(goals)
      .where(eq(goals.websiteId, input.websiteId))
      .orderBy(asc(goals.name));
  });
