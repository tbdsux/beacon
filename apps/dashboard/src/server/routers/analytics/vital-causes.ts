import { getVitalCauses } from "@beacon/db-clickhouse";
import { rangeInputSchema } from "@/lib/schemas/analytics";
import { requireWebsite } from "../../auth/website-access";
import { authedProcedure } from "../../orpc";
import { toRange } from "./_range";

/** Signed-in only: selectors and image URLs describe the site's markup, so share links get none. */
export const vitalCauses = authedProcedure
  .input(rangeInputSchema)
  .handler(async ({ input, context }) => {
    await requireWebsite(context, input.websiteId, "view");

    return getVitalCauses(context.clickhouse, toRange(input));
  });
