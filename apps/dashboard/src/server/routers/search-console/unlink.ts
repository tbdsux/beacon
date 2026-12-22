import { searchConsoleLinks } from "@beacon/db-postgres";
import { enqueue } from "@beacon/queue";
import { eq } from "drizzle-orm";
import { websiteIdSchema } from "@/lib/schemas/websites";
import { requireWebsite } from "../../auth/website-access";
import { authedProcedure } from "../../orpc";

/** Forgets the property and deletes the keywords stored for it. */
export const unlink = authedProcedure
  .input(websiteIdSchema)
  .handler(async ({ input, context }) => {
    const { websiteId } = input;

    await requireWebsite(context, websiteId, "manage");

    const [removed] = await context.db
      .delete(searchConsoleLinks)
      .where(eq(searchConsoleLinks.websiteId, websiteId))
      .returning({ id: searchConsoleLinks.id });

    if (removed) {
      await enqueue(context.queues, "imports", "delete-search-data", {
        websiteId,
        linkId: removed.id,
      });
    }

    return { ok: true };
  });
