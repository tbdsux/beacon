import { websiteIdSchema } from "@/lib/schemas/websites";
import { requireWebsite } from "../../auth/website-access";
import { authedProcedure } from "../../orpc";
import { findLink } from "./_link";

/** The linked property and how its sync is doing, or null. */
export const status = authedProcedure
  .input(websiteIdSchema)
  .handler(async ({ input, context }) => {
    await requireWebsite(context, input.websiteId, "view");

    const link = await findLink(context.db, input.websiteId);

    return link
      ? {
          siteUrl: link.siteUrl,
          lastSyncedAt: link.lastSyncedAt,
          progress: link.progress,
          resumeAt: link.resumeAt,
          error: link.error,
        }
      : null;
  });
