import { getJourneyPages } from "@beacon/db-clickhouse";
import { rangeInputSchema } from "@/lib/schemas/analytics";
import { requireWebsite } from "../../auth/website-access";
import { authedProcedure } from "../../orpc";
import { toRange } from "./_range";

/** The pages to pick from on the Journeys tab. Members only, like the journeys themselves. */
export const journeyPages = authedProcedure
  .input(rangeInputSchema)
  .handler(async ({ input, context }) => {
    await requireWebsite(context, input.websiteId, "view");

    return getJourneyPages(context.clickhouse, {
      ...toRange(input),
      limit: 100,
    });
  });
