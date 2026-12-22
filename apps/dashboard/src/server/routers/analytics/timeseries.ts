import { getTimeseries } from "@beacon/db-clickhouse";
import { rangeInputSchema } from "@/lib/schemas/analytics";
import { requireAnalyticsAccess } from "../../auth/website-access";
import { optionalAuthProcedure } from "../../orpc";
import { granularityFor, toRange } from "./_range";

export const timeseries = optionalAuthProcedure
  .input(rangeInputSchema)
  .handler(async ({ input, context }) => {
    const { website, shared } = await requireAnalyticsAccess(
      context,
      input.websiteId,
      input.filters,
    );
    const range = toRange(input, shared);
    const granularity = granularityFor(range);
    const points = await getTimeseries(context.clickhouse, {
      ...range,
      timeZone: website.timezone,
      granularity,
    });

    return { granularity, timeZone: website.timezone, points };
  });
