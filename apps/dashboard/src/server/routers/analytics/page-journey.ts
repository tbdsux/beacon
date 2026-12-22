import { getPageJourney } from "@beacon/db-clickhouse";
import { pageJourneyInputSchema } from "@/lib/schemas/analytics";
import { requireWebsite } from "../../auth/website-access";
import { authedProcedure } from "../../orpc";
import { toRange } from "./_range";

/** Pages seen right before and after one page. Members only: share links do not expose journeys. */
export const pageJourney = authedProcedure
  .input(pageJourneyInputSchema)
  .handler(async ({ input, context }) => {
    await requireWebsite(context, input.websiteId, "view");

    return getPageJourney(context.clickhouse, {
      ...toRange(input),
      page: input.page,
      limit: 10,
    });
  });
