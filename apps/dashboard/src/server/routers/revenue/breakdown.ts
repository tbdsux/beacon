import { getRevenueBreakdown } from "@beacon/db-clickhouse";
import { revenueBreakdownInputSchema } from "@/lib/schemas/revenue";
import { requireWebsite } from "../../auth/website-access";
import { authedProcedure } from "../../orpc";
import { toRange } from "../analytics/_range";

export const breakdown = authedProcedure
  .input(revenueBreakdownInputSchema)
  .handler(async ({ input, context }) => {
    await requireWebsite(context, input.websiteId, "view");

    return getRevenueBreakdown(context.clickhouse, {
      ...toRange(input),
      type: input.type,
      currency: input.currency,
      limit: input.limit,
    });
  });
