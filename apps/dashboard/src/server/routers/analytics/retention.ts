import { getRetention } from "@beacon/db-clickhouse";
import { retentionInputSchema } from "@/lib/schemas/analytics";
import { requireWebsite } from "../../auth/website-access";
import { authedProcedure } from "../../orpc";
import { toRange } from "./_range";

/** Cohorts of identified users, as counts only. Members only: share links do not expose retention. */
export const retention = authedProcedure
  .input(retentionInputSchema)
  .handler(async ({ input, context }) => {
    const { website } = await requireWebsite(context, input.websiteId, "view");
    const [report, settings] = await Promise.all([
      getRetention(context.clickhouse, {
        ...toRange(input),
        timeZone: website.timezone,
        period: input.period,
      }),
      context.db.query.systemSettings.findFirst({
        columns: { dataRetentionDays: true },
      }),
    ]);
    const days = settings?.dataRetentionDays ?? 0;
    const cutoff = new Date(Date.now() - days * 86_400_000);

    return {
      ...report,
      /** Set when events before it are gone, so a user last seen before it counts as new. */
      deletedBefore:
        days > 0 && website.createdAt < cutoff ? cutoff.toISOString() : null,
    };
  });
