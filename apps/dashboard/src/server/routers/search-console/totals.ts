import { getSearchTotals } from "@beacon/db-clickhouse";
import { searchRangeSchema } from "@/lib/schemas/search-console";
import { authedProcedure } from "../../orpc";
import { searchQuery } from "./_link";

export const totals = authedProcedure
  .input(searchRangeSchema)
  .handler(async ({ input, context }) => {
    const query = await searchQuery(context, input);

    return query && getSearchTotals(context.clickhouse, query);
  });
