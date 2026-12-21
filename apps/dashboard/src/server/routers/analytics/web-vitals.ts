import { getWebVitals } from "@beacon/db-clickhouse";
import { ORPCError } from "@orpc/server";
import { rangeInputSchema } from "@/lib/schemas/analytics";
import { requireAnalyticsAccess } from "../../auth/website-access";
import { optionalAuthProcedure } from "../../orpc";
import { toRange } from "./_range";

export const webVitals = optionalAuthProcedure
  .input(rangeInputSchema)
  .handler(async ({ input, context }) => {
    const { website, shared } = await requireAnalyticsAccess(
      context,
      input.websiteId,
      input.filters,
    );

    // The share page hides the panel when tracking is off; keep the API consistent with it.
    if (shared && !website.trackWebVitals) {
      throw new ORPCError("NOT_FOUND", { message: "Website not found" });
    }

    return getWebVitals(context.clickhouse, toRange(input));
  });
