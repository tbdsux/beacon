import { annotations } from "@beacon/db-postgres";
import { and, desc, eq, gte, lt } from "drizzle-orm";
import { z } from "zod";
import { boundedRange } from "@/lib/schemas/analytics";
import { requireAnalyticsAccess } from "../../auth/website-access";
import { optionalAuthProcedure } from "../../orpc";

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
    const { shared } = await requireAnalyticsAccess(context, input.websiteId);

    // Newest first, so the limit drops the oldest markers; the chart doesn't rely on order.
    const rows = await context.db
      .select()
      .from(annotations)
      .where(
        and(
          eq(annotations.websiteId, input.websiteId),
          gte(annotations.occurredAt, new Date(input.from)),
          lt(annotations.occurredAt, new Date(input.to)),
        ),
      )
      .orderBy(desc(annotations.occurredAt))
      .limit(500);

    // Deploys posted from CI carry commit messages. The shared chart only needs the titles.
    return shared
      ? rows.map((row) => ({ ...row, description: null, createdBy: null }))
      : rows;
  });
