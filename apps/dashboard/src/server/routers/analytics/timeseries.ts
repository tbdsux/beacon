import {
  getImportedTimeseries,
  getTimeseries,
  mergeTimeseries,
} from "@beacon/db-clickhouse";
import { rangeInputSchema } from "@/lib/schemas/analytics";
import { requireAnalyticsAccess } from "../../auth/website-access";
import { optionalAuthProcedure } from "../../orpc";
import { importedHistory } from "./_imported";
import { granularityFor, toRange } from "./_range";

export const timeseries = optionalAuthProcedure
  .input(rangeInputSchema)
  .handler(async ({ input, context }) => {
    const { website, shared } = await requireAnalyticsAccess(
      context,
      input.websiteId,
      input.filters,
    );
    const range = toRange(input, shared);
    const history = input.imported
      ? await importedHistory(context, {
          range,
          timeZone: website.timezone,
          shared,
        })
      : null;
    const spans = history?.spansOf(range.from, range.to) ?? [];
    const detail = granularityFor(range);
    // Imports only know whole days, so a short range that has some is shown by day.
    const granularity = spans.length > 0 && detail === "hour" ? "day" : detail;
    const own = await getTimeseries(context.clickhouse, {
      ...range,
      timeZone: website.timezone,
      granularity,
    });
    const points =
      spans.length > 0 && granularity !== "hour"
        ? mergeTimeseries(
            own,
            await getImportedTimeseries(context.clickhouse, {
              websiteId: range.websiteId,
              spans,
              granularity,
            }),
          )
        : own;

    return { granularity, timeZone: website.timezone, points };
  });
