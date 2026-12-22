import { getEventRevenue, getGoalStats } from "@beacon/db-clickhouse";
import { goals } from "@beacon/db-postgres";
import { eq } from "drizzle-orm";
import { rangeInputSchema } from "@/lib/schemas/analytics";
import { requireWebsite } from "../../auth/website-access";
import { authedProcedure } from "../../orpc";
import { toRange } from "../analytics/_range";

/** Conversions, completions, rate and revenue of every goal of the website. */
export const stats = authedProcedure
  .input(rangeInputSchema)
  .handler(async ({ input, context }) => {
    await requireWebsite(context, input.websiteId, "view");

    const list = await context.db.query.goals.findMany({
      where: eq(goals.websiteId, input.websiteId),
    });
    const range = toRange(input);
    const [results, revenue] = await Promise.all([
      getGoalStats(context.clickhouse, { ...range, goals: list }),
      getEventRevenue(context.clickhouse, {
        ...range,
        eventNames: list.filter((g) => g.type === "event").map((g) => g.value),
      }),
    ]);

    return list.map((goal, i) => ({
      goalId: goal.id,
      ...results[i]!,
      revenue:
        goal.type === "event"
          ? revenue.filter((r) => r.eventName === goal.value)
          : [],
    }));
  });
