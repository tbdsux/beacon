import { getLiveEvents } from "@beacon/db-clickhouse";
import { websiteIdSchema } from "@/lib/schemas/websites";
import { requireWebsite } from "../../auth/website-access";
import { authedProcedure } from "../../orpc";

export const liveStream = authedProcedure
  .input(websiteIdSchema)
  .handler(async ({ input, context }) => {
    await requireWebsite(context, input.websiteId, "view");

    return getLiveEvents(context.clickhouse, input.websiteId);
  });
