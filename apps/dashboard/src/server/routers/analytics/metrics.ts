import {
  getImportedMetric,
  getMetric,
  mergeMetric,
} from "@beacon/db-clickhouse";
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
    const range = toRange(input);
    const { type, limit } = input;
    const history = input.imported
      ? await importedHistory(context, {
          range,
          timeZone: website.timezone,
          shared,
        })
      : null;
    const spans = history?.spansOf(range.from, range.to) ?? [];

    if (spans.length === 0) {
      return getMetric(context.clickhouse, { ...range, type, limit });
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
