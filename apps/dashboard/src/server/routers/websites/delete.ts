import { googleConnections, websites } from "@beacon/db-postgres";
import { enqueue } from "@beacon/queue";
import { eq } from "drizzle-orm";
import { websiteIdSchema } from "@/lib/schemas/websites";
import { requireWebsite } from "../../auth/website-access";
import { revokeGoogleTokens } from "../../google";
import { authedProcedure } from "../../orpc";

/** Removes the site now; its ClickHouse rows are deleted asynchronously by the worker. */
export const remove = authedProcedure
  .input(websiteIdSchema)
  .handler(async ({ input, context }) => {
    await requireWebsite(context, input.websiteId, "manage");

    const connections = await context.db
      .select()
      .from(googleConnections)
      .where(eq(googleConnections.websiteId, input.websiteId));

    await context.db.delete(websites).where(eq(websites.id, input.websiteId));

    try {
      await enqueue(
        context.queues,
        "maintenance",
        "delete-website-analytics",
        { websiteId: input.websiteId },
        { jobId: `delete-website-${input.websiteId}` },
      );
    } catch (error) {
      // The retention job also removes analytics for websites that no longer exist.
      console.error("failed to enqueue website analytics deletion", error);
    }

    // Best effort: the tokens are already gone from here.
    await revokeGoogleTokens(connections);

    return { ok: true };
  });
