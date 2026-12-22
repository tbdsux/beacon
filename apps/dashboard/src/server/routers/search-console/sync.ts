import { ORPCError } from "@orpc/server";
import { websiteIdSchema } from "@/lib/schemas/websites";
import { requireWebsite } from "../../auth/website-access";
import { authedProcedure } from "../../orpc";
import { findLink, startSync } from "./_link";

/** Runs the daily sync now. Does nothing while one is already queued or running. */
export const sync = authedProcedure
  .input(websiteIdSchema)
  .handler(async ({ input, context }) => {
    await requireWebsite(context, input.websiteId, "manage");

    const link = await findLink(context.db, input.websiteId);

    if (!link) {
      throw new ORPCError("NOT_FOUND", { message: "No property is linked" });
    }

    await startSync(context, link.id);

    return { ok: true };
  });
