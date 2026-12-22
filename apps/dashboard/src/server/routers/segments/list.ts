import { segments } from "@beacon/db-postgres";
import { asc, eq } from "drizzle-orm";
import { websiteIdSchema } from "@/lib/schemas/websites";
import { requireWebsite } from "../../auth/website-access";
import { authedProcedure } from "../../orpc";

/** Members only: share links do not expose segments. */
export const list = authedProcedure
  .input(websiteIdSchema)
  .handler(async ({ input, context }) => {
    await requireWebsite(context, input.websiteId, "view");

    return context.db
      .select()
      .from(segments)
      .where(eq(segments.websiteId, input.websiteId))
      .orderBy(asc(segments.name));
  });
