import { getOverview } from "@beacon/db-clickhouse";
import { rangeInputSchema } from "@/lib/schemas/analytics";
import { requireAnalyticsAccess } from "../../auth/website-access";
import { optionalAuthProcedure } from "../../orpc";
import { toRange } from "./_range";

/** KPIs for the range plus the immediately preceding period of equal length. */
export const overview = optionalAuthProcedure
  .input(rangeInputSchema)
  .handler(async ({ input, context }) => {
    const { shared } = await requireAnalyticsAccess(
      context,
      input.websiteId,
      input.filters,
    );
    const range = toRange(input, shared);
    const span = range.to.getTime() - range.from.getTime();
    const [current, previous] = await Promise.all([
      getOverview(context.clickhouse, range),
      getOverview(context.clickhouse, {
        ...range,
        from: new Date(range.from.getTime() - span),
        to: range.from,
      }),
    ]);

    return { current, previous };
  });
