import { getEventProperties } from "@beacon/db-clickhouse";
import { eventPropsInputSchema } from "@/lib/schemas/analytics";
import { requireWebsite } from "../../auth/website-access";
import { authedProcedure } from "../../orpc";
import { toRange } from "./_range";

/**
 * Property key/value breakdown for one custom event.
 * Members only: share links do not expose event properties.
 */
export const events = authedProcedure
  .input(eventPropsInputSchema)
  .handler(async ({ input, context }) => {
    await requireWebsite(context, input.websiteId, "view");

    return getEventProperties(context.clickhouse, {
      ...toRange(input),
      eventName: input.eventName,
    });
  });
