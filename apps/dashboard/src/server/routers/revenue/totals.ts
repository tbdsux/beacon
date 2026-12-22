import { getRevenue } from "@beacon/db-clickhouse";
import { rangeInputSchema } from "@/lib/schemas/analytics";
import { requireWebsite } from "../../auth/website-access";
import { authedProcedure } from "../../orpc";
import { toRange } from "../analytics/_range";

export const totals = authedProcedure
  .input(rangeInputSchema)
  .handler(async ({ input, context }) => {
    await requireWebsite(context, input.websiteId, "view");

    return getRevenue(context.clickhouse, toRange(input));
  });
