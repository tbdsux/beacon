import { getPageEngagement } from "@beacon/db-clickhouse";
import { rangeInputSchema } from "@/lib/schemas/analytics";
import { requireWebsite } from "../../auth/website-access";
import { authedProcedure } from "../../orpc";
import { toRange } from "./_range";

/** Average time and scroll depth of the most viewed pages. Members only. */
export const engagement = authedProcedure
  .input(rangeInputSchema)
  .handler(async ({ input, context }) => {
    await requireWebsite(context, input.websiteId, "view");

    return getPageEngagement(context.clickhouse, {
      ...toRange(input),
      limit: 10,
    });
  });
