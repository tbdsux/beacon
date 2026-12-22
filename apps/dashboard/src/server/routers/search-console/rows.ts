import { getSearchRows } from "@beacon/db-clickhouse";
import { searchRowsSchema } from "@/lib/schemas/search-console";
import { authedProcedure } from "../../orpc";
import { searchQuery } from "./_link";

/** Top queries or pages, or the pages of one query and the queries of one page. */
export const rows = authedProcedure
  .input(searchRowsSchema)
  .handler(async ({ input, context }) => {
    const query = await searchQuery(context, input);

    return query
      ? getSearchRows(context.clickhouse, {
          ...query,
          by: input.by,
          limit: input.limit,
          ...(input.within !== undefined && { within: input.within }),
        })
      : [];
  });
