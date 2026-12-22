import { getMetric } from "@beacon/db-clickhouse";
import { goals } from "@beacon/db-postgres";
import { ORPCError } from "@orpc/server";
import { and, eq } from "drizzle-orm";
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

    if (shared && input.goalId) {
      throw new ORPCError("FORBIDDEN", {
        message: "Shared dashboards don't include goals",
      });
    }

    // A link can outlive its goal: the breakdown then comes back without conversions.
    const goal = input.goalId
      ? await context.db.query.goals.findFirst({
          where: and(
            eq(goals.id, input.goalId),
            eq(goals.websiteId, input.websiteId),
          ),
        })
      : undefined;

    if (shared && (input.type === "notFound" || input.type === "forms")) {
      throw new ORPCError("FORBIDDEN", {
        message: "Shared dashboards don't include 404 pages or form submits",
      });
    }

    return getMetric(context.clickhouse, {
      ...toRange(input, shared),
      type: input.type,
      limit: input.limit,
      goal,
    });
  });
