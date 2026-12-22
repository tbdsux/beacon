import { getMetric } from "@beacon/db-clickhouse";
import { ORPCError } from "@orpc/server";
import { metricInputSchema } from "@/lib/schemas/analytics";
import { requireAnalyticsAccess } from "../../auth/website-access";
import { optionalAuthProcedure } from "../../orpc";
import { toRange } from "./_range";

export const metrics = optionalAuthProcedure
  .input(metricInputSchema)
  .handler(async ({ input, context }) => {
    const { shared } = await requireAnalyticsAccess(
      context,
      input.websiteId,
      input.filters,
    );

    if (shared && (input.type === "notFound" || input.type === "forms")) {
      throw new ORPCError("FORBIDDEN", {
        message: "Shared dashboards don't include 404 pages or form submits",
      });
    }

    return getMetric(context.clickhouse, {
      ...toRange(input, shared),
      type: input.type,
      limit: input.limit,
    });
  });
