import { getFunnel } from "@beacon/db-clickhouse";
import { funnels } from "@beacon/db-postgres";
import { ORPCError } from "@orpc/server";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { rangeInputSchema } from "@/lib/schemas/analytics";
import { requireWebsite } from "../../auth/website-access";
import { authedProcedure } from "../../orpc";
import { toRange } from "../analytics/_range";

export const evaluate = authedProcedure
  .input(rangeInputSchema.and(z.object({ funnelId: z.uuid() })))
  .handler(async ({ input, context }) => {
    await requireWebsite(context, input.websiteId, "view");

    const funnel = await context.db.query.funnels.findFirst({
      where: and(
        eq(funnels.id, input.funnelId),
        eq(funnels.websiteId, input.websiteId),
      ),
    });

    if (!funnel) {
      throw new ORPCError("NOT_FOUND");
    }

    return getFunnel(context.clickhouse, {
      ...toRange(input),
      steps: funnel.steps,
      windowSeconds: funnel.windowSeconds,
    });
  });
