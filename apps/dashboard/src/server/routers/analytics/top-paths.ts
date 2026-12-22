import { getTopPaths } from "@beacon/db-clickhouse";
import { rangeInputSchema } from "@/lib/schemas/analytics";
import { requireWebsite } from "../../auth/website-access";
import { authedProcedure } from "../../orpc";
import { toRange } from "./_range";

/** Most common first pages of a visit. Members only: share links do not expose journeys. */
export const topPaths = authedProcedure
  .input(rangeInputSchema)
  .handler(async ({ input, context }) => {
    await requireWebsite(context, input.websiteId, "view");

    return getTopPaths(context.clickhouse, { ...toRange(input), limit: 10 });
  });
