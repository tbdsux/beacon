import {
  getImportedTotals,
  getOverview,
  mergeOverview,
} from "@beacon/db-clickhouse";
import { rangeInputSchema } from "@/lib/schemas/analytics";
import { requireAnalyticsAccess } from "../../auth/website-access";
import { optionalAuthProcedure } from "../../orpc";
import { importedHistory } from "./_imported";
import { toRange } from "./_range";

/** KPIs for the range plus the immediately preceding period of equal length. */
export const overview = optionalAuthProcedure
  .input(rangeInputSchema)
  .handler(async ({ input, context }) => {
    const { website, shared } = await requireAnalyticsAccess(
      context,
      input.websiteId,
      input.filters,
    );
    const range = toRange(input, shared);
    const span = range.to.getTime() - range.from.getTime();
    const before = {
      ...range,
      from: new Date(range.from.getTime() - span),
      to: range.from,
    };
    const [current, previous, history] = await Promise.all([
      getOverview(context.clickhouse, range),
      getOverview(context.clickhouse, before),
      // Without the filters, to tell that they are why imported data is missing.
      importedHistory(context, {
        range: { ...range, filters: {} },
        timeZone: website.timezone,
        shared,
      }),
    ]);
    const spans = history?.spansOf(range.from, range.to) ?? [];
    const spansBefore = history?.spansOf(before.from, before.to) ?? [];

    if (!history || spans.length + spansBefore.length === 0) {
      return { current, previous, imported: null };
    }

    const filtered = Object.keys(input.filters).length > 0;
    /** What the view has, or could have, from imports; reported even while they are left out. */
    const imported = {
      included: input.imported && !filtered,
      filtered,
      sources: [
        ...new Set(
          [...spans, ...spansBefore].map((s) => history.sourceOf(s.importId)),
        ),
      ],
      /** Imported days of this range; null when only the previous period has some. */
      days:
        spans.length > 0
          ? {
              from: spans.map((s) => s.from).toSorted()[0]!,
              to: spans
                .map((s) => s.to)
                .toSorted()
                .at(-1)!,
            }
          : null,
    };

    if (!imported.included) {
      return { current, previous, imported };
    }

    const { websiteId } = range;
    const [totals, totalsBefore] = await Promise.all([
      getImportedTotals(context.clickhouse, { websiteId, spans }),
      getImportedTotals(context.clickhouse, { websiteId, spans: spansBefore }),
    ]);

    return {
      current: mergeOverview(current, totals),
      previous: mergeOverview(previous, totalsBefore),
      imported,
    };
  });
