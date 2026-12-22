import {
  getImportedMetric,
  getMetric,
  mergeMetric,
} from "@beacon/db-clickhouse";
import { goals } from "@beacon/db-postgres";
import { ORPCError } from "@orpc/server";
import { and, eq } from "drizzle-orm";
import { metricInputSchema } from "@/lib/schemas/analytics";
import { requireAnalyticsAccess } from "../../auth/website-access";
import { optionalAuthProcedure } from "../../orpc";
import { importedHistory } from "./_imported";
import { toRange } from "./_range";

/**
 * shortcut: a value outside both lists' top 1,000 could still belong in the merged top 100, rank in
 * ClickHouse if a site ever has breakdowns that flat.
 */
const MERGE_ROWS = 1000;

export const metrics = optionalAuthProcedure
  .input(metricInputSchema)
  .handler(async ({ input, context }) => {
    const { website, shared } = await requireAnalyticsAccess(
      context,
      input.websiteId,
      input.filters,
    );

    if (shared && input.goalId) {
      throw new ORPCError("FORBIDDEN", {
        message: "Shared dashboards don't include goals",
      });
    }

    // A link can outlive its goal: the breakdown then comes back without conversions.
    const goal = input.goalId
      ? await context.db.query.goals.findFirst({
          where: and(
            eq(goals.id, input.goalId),
            eq(goals.websiteId, input.websiteId),
          ),
        })
      : undefined;

    if (shared && (input.type === "notFound" || input.type === "forms")) {
      throw new ORPCError("FORBIDDEN", {
        message: "Shared dashboards don't include 404 pages or form submits",
      });
    }

    const range = toRange(input, shared);
    const { type, limit } = input;
    // Imported rows have no conversions, and would no longer fit the rate beside them.
    const history =
      input.imported && !goal
        ? await importedHistory(context, {
            range,
            timeZone: website.timezone,
            shared,
          })
        : null;
    const spans = history?.spansOf(range.from, range.to) ?? [];

    if (spans.length === 0) {
      return getMetric(context.clickhouse, { ...range, type, limit, goal });
    }

    const [own, imported] = await Promise.all([
      getMetric(context.clickhouse, { ...range, type, limit: MERGE_ROWS }),
      getImportedMetric(context.clickhouse, {
        websiteId: range.websiteId,
        spans,
        type,
        limit: MERGE_ROWS,
      }),
    ]);

    return mergeMetric(own, imported, type, limit);
  });
