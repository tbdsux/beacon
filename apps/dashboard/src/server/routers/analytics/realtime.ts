import { getRealtime } from "@beacon/db-clickhouse";
import { websiteIdSchema } from "@/lib/schemas/websites";
import { requireWebsite } from "../../auth/website-access";
import { authedProcedure } from "../../orpc";

/** Members only: share links do not expose the live panel. */
export const realtime = authedProcedure
  .input(websiteIdSchema)
  .handler(async ({ input, context }) => {
    await requireWebsite(context, input.websiteId, "view");

    return getRealtime(context.clickhouse, input.websiteId);
  });
