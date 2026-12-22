import { z } from "zod";
import { boundedRange } from "@/lib/schemas/analytics";
import { requireAnalyticsAccess } from "../../auth/website-access";
import { optionalAuthProcedure } from "../../orpc";
import { listAnnotations } from "./_queries";

export const list = optionalAuthProcedure
  .input(
    boundedRange(
      z.object({
        websiteId: z.uuid(),
        from: z.iso.datetime(),
        to: z.iso.datetime(),
      }),
    ),
  )
  .handler(async ({ input, context }) => {
    await requireAnalyticsAccess(context, input.websiteId);

    // The chart doesn't rely on order.
    return listAnnotations(
      context.db,
      {
        websiteId: input.websiteId,
        from: new Date(input.from),
        to: new Date(input.to),
      },
      500,
    );
  });
