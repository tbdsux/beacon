import { getJsErrors } from "@beacon/db-clickhouse";
import { rangeInputSchema } from "@/lib/schemas/analytics";
import { requireWebsite } from "../../auth/website-access";
import { authedProcedure } from "../../orpc";
import { toRange } from "./_range";

/** Members only: messages and stack traces can hold more than the site's owner wants public. */
export const jsErrors = authedProcedure
  .input(rangeInputSchema)
  .handler(async ({ input, context }) => {
    await requireWebsite(context, input.websiteId, "view");

    return getJsErrors(context.clickhouse, toRange(input));
  });
