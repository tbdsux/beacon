import { deployRange, getVitalChanges } from "@beacon/db-clickhouse";
import { annotations, nearestDeploys } from "@beacon/db-postgres";
import { DEPLOY_CATEGORY } from "@beacon/shared";
import { ORPCError } from "@orpc/server";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { filtersSchema } from "@/lib/schemas/analytics";
import { requireWebsite } from "../../auth/website-access";
import { authedProcedure } from "../../orpc";

/** Web Vitals before and after one deploy. Signed-in only: share links don't name deploys here. */
export const deployImpact = authedProcedure
  .input(
    z.object({
      websiteId: z.uuid(),
      annotationId: z.uuid(),
      filters: filtersSchema.default({}),
    }),
  )
  .handler(async ({ input, context }) => {
    await requireWebsite(context, input.websiteId, "view");

    const deploy = await context.db.query.annotations.findFirst({
      columns: { id: true, title: true, description: true, occurredAt: true },
      where: and(
        eq(annotations.id, input.annotationId),
        eq(annotations.websiteId, input.websiteId),
        eq(annotations.category, DEPLOY_CATEGORY),
      ),
    });

    if (!deploy) {
      throw new ORPCError("NOT_FOUND", { message: "Deploy not found" });
    }

    const { websiteId, filters } = input;
    const { occurredAt } = deploy;
    const range = deployRange(
      occurredAt,
      await nearestDeploys(context.db, { ...deploy, websiteId }),
    );
    const changes = await getVitalChanges(context.clickhouse, {
      websiteId,
      from: range.from,
      to: range.to,
      filters,
      deployedAt: occurredAt,
    });

    return { deploy, ...range, ...changes };
  });
