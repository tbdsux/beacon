import type { RangeQuery } from "@beacon/db-clickhouse";
import { importedHistory } from "../routers/analytics/_imported";
import type { ToolContext } from "./tool";

/** Joins what applies into the result's `note`; spread it into the result. */
export function withNotes(...notes: (string | false | undefined)[]): {
  note?: string;
} {
  const note = notes.filter(Boolean).join(" ");

  return note ? { note } : {};
}

/** Set when the dashboard fills days of the range from another tool's history, which no tool here reads. */
export async function importedNote(
  { db, clickhouse }: ToolContext,
  range: RangeQuery,
  timeZone: string,
): Promise<string | undefined> {
  const history = await importedHistory(
    { db, clickhouse },
    { range, timeZone, shared: false },
  );
  const spans = history?.spansOf(range.from, range.to) ?? [];
  const from = spans.map((s) => s.from).toSorted()[0];
  const to = spans
    .map((s) => s.to)
    .toSorted()
    .at(-1);

  return from && to
    ? `The dashboard adds daily totals imported from another analytics tool for ${from} to ${to}. They are missing here, so low numbers on those days don't mean low traffic.`
    : undefined;
}
