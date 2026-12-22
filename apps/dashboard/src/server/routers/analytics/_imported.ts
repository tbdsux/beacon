import {
  addDays,
  getFirstDay,
  pickSpans,
  wholeDays,
  type ClickHouseClient,
  type ImportedSpan,
  type RangeQuery,
} from "@beacon/db-clickhouse";
import { imports, type Db } from "@beacon/db-postgres";
import type { ImportSource } from "@beacon/shared";
import { and, desc, eq } from "drizzle-orm";

interface Input {
  range: RangeQuery;
  timeZone: string;
  /** Share links never see imported data. */
  shared: boolean;
}

export interface ImportedHistory {
  /** The days of a range to read from imports; none once Beacon has its own. */
  spansOf: (from: Date, to: Date) => ImportedSpan[];
  sourceOf: (importId: string) => ImportSource;
}

/**
 * A website's completed imports, cut to the days before Beacon's own first event so that no day
 * counts twice. Null when they do not apply: on share links, and with a filter, which daily totals
 * cannot answer.
 */
export async function importedHistory(
  ctx: { db: Db; clickhouse: ClickHouseClient },
  { range, timeZone, shared }: Input,
): Promise<ImportedHistory | null> {
  if (shared || Object.keys(range.filters ?? {}).length > 0) {
    return null;
  }

  const completed = await ctx.db
    .select({
      importId: imports.id,
      source: imports.source,
      from: imports.startDate,
      to: imports.endDate,
    })
    .from(imports)
    .where(
      and(
        eq(imports.websiteId, range.websiteId),
        eq(imports.status, "completed"),
      ),
    )
    .orderBy(desc(imports.createdAt));

  if (completed.length === 0) {
    return null;
  }

  const firstDay = await getFirstDay(ctx.clickhouse, range.websiteId, timeZone);
  // Null dates: retention has deleted every day of the import.
  const spans = completed.flatMap(({ importId, from, to }) =>
    from && to ? [{ importId, from, to }] : [],
  );

  return {
    spansOf: (from, to) => {
      const days = wholeDays(from, to, timeZone);
      const last = firstDay ? addDays(firstDay, -1) : days.to;

      return pickSpans(spans, {
        from: days.from,
        to: last < days.to ? last : days.to,
      });
    },
    sourceOf: (importId) =>
      completed.find((i) => i.importId === importId)!.source,
  };
}
