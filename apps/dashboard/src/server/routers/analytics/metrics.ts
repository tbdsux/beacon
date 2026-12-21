import { getMetric } from "@beacon/db-clickhouse";
import { metricInputSchema } from "@/lib/schemas/analytics";
import { requireAnalyticsAccess } from "../../auth/website-access";
import { optionalAuthProcedure } from "../../orpc";
import { toRange } from "./_range";

export const metrics = optionalAuthProcedure
  .input(metricInputSchema)
  .handler(async ({ input, context }) => {
    await requireAnalyticsAccess(context, input.websiteId, input.filters);

    return getMetric(context.clickhouse, {
      ...toRange(input),
      type: input.type,
      limit: input.limit,
    });
  });
