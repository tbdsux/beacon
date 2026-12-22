import { websiteIdSchema } from "@/lib/schemas/websites";
import { requireWebsite } from "../../auth/website-access";
import { authedProcedure } from "../../orpc";
import { listFunnels } from "./_queries";

/** Members only: share links do not expose funnels. */
export const list = authedProcedure
  .input(websiteIdSchema)
  .handler(async ({ input, context }) => {
    await requireWebsite(context, input.websiteId, "view");

    return listFunnels(context.db, input.websiteId);
  });
