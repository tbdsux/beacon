import { searchConsoleLinks } from "@beacon/db-postgres";
import { enqueue } from "@beacon/queue";
import { ORPCError } from "@orpc/server";
import { eq } from "drizzle-orm";
import { searchPropertySchema } from "@/lib/schemas/imports";
import { requireWebsite } from "../../auth/website-access";
import { callGoogle } from "../../google";
import { authedProcedure } from "../../orpc";
import { findLink, startSync } from "./_link";

/** Links a property and starts reading its history. Another property's keywords are deleted first. */
export const link = authedProcedure
  .input(searchPropertySchema)
  .handler(async ({ input, context }) => {
    const { websiteId, siteUrl } = input;

    await requireWebsite(context, websiteId, "manage");

    const sites = await callGoogle(
      context.db,
      websiteId,
      "search_console",
      (api) => api.listSearchConsoleSites(),
    );

    if (!sites.includes(siteUrl)) {
      throw new ORPCError("BAD_REQUEST", {
        message: "The connected Google account can't read this property",
      });
    }

    const previous = await findLink(context.db, websiteId);
    let linkId = previous?.id;

    if (previous?.siteUrl !== siteUrl) {
      linkId = await context.db.transaction(async (tx) => {
        await tx
          .delete(searchConsoleLinks)
          .where(eq(searchConsoleLinks.websiteId, websiteId));

        const [row] = await tx
          .insert(searchConsoleLinks)
          .values({
            websiteId,
            siteUrl,
            createdBy: context.user.id,
          })
          .returning({ id: searchConsoleLinks.id });

        return row!.id;
      });
    }

    await startSync(context, linkId!);

    if (previous && previous.id !== linkId) {
      // The retention job would find these rows too, a day later.
      await enqueue(context.queues, "imports", "delete-search-data", {
        websiteId,
        linkId: previous.id,
      });
    }

    return { ok: true };
  });
