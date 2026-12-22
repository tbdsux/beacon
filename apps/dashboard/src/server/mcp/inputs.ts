import {
  FILTER_KEYS,
  FILTER_OPERATORS,
  PROP_FILTER_PREFIX,
  type Filters,
} from "@beacon/shared";
import { z } from "zod";
import {
  offsetIn,
  resolveRange,
  safeTimeZone,
  startOfDayIn,
  todayIn,
  type DateRange,
  type ResolvedRange,
} from "@/features/analytics/date-range";
import {
  filterFieldSchema,
  filterSchema,
  MAX_FILTERS,
  rangeInputSchema,
} from "@/lib/schemas/analytics";
import { toRange } from "../routers/analytics/_range";
import { ToolError, type Website } from "./tool";

/** Spread into a tool's input, then read with `toQuery`. */
export const rangeInput = {
  range: z
    .enum(["today", "yesterday", "24h", "7d", "30d", "90d", "12mo"])
    .optional()
    .describe(
      "Relative period in the website's timezone. 7d, 30d and 90d include today. Default: 7d. For exact dates use from and to instead.",
    ),
  from: z
    .string()
    .optional()
    .describe(
      "Start: a date like 2026-12-15, or a datetime like 2026-12-15T09:00. Read in the website's timezone unless it ends in Z or an offset.",
    ),
  to: z
    .string()
    .optional()
    .describe(
      "End, same formats. A date includes that whole day, so one day is from and to on the same date. A datetime is exclusive. Default: now.",
    ),
};

/** Spread into a tool's input, then read with `toQuery`. */
export const filtersInput = {
  filters: z
    .array(
      z.strictObject({
        field: z
          .union(filterFieldSchema.options, {
            error: `Use one of ${FILTER_KEYS.join(", ")}, or prop:<name>`,
          })
          .describe(
            "What to match, or prop:<name> for a custom event property.",
          ),
        op: z
          .enum(FILTER_OPERATORS)
          .default("is")
          .describe(
            "is and isNot match exactly. contains and notContains ignore case. isNot and notContains drop every visit with a match.",
          ),
        values: filterSchema.shape.values.describe(
          "Matches any of these. Use values as get_breakdown returns them, for example the country code US.",
        ),
      }),
    )
    .max(MAX_FILTERS)
    .optional()
    .describe(
      "All filters must match. At most one per field. is and contains match single events, and a pageview has no event name or properties. So with such a filter on event or prop:<name>, pageviews are 0 and breakdowns that count pageviews, entry and exit are empty. Visitors, visits, channels and the other breakdowns work.",
    ),
};

type RangeArgs = {
  [K in keyof typeof rangeInput]?: z.output<(typeof rangeInput)[K]>;
};
type FilterArgs = z.output<(typeof filtersInput)["filters"]>;

const isDate = (value: string) => z.iso.date().safeParse(value).success;
// With an offset, Zod takes seconds or no seconds, not either.
const zonedSchema = z.union([
  z.iso.datetime({ offset: true }),
  z.iso.datetime({ offset: true, precision: -1 }),
]);

/** The instant a `from` or `to` argument means. */
function instant(name: "from" | "to", value: string, timeZone: string): number {
  if (isDate(value)) {
    const [y = 0, m = 0, d = 0] = value.split("-").map(Number);

    return startOfDayIn(timeZone, y, m - 1, name === "to" ? d + 1 : d);
  }

  if (zonedSchema.safeParse(value).success) {
    return Date.parse(value);
  }

  if (z.iso.datetime({ local: true }).safeParse(value).success) {
    return fromWallClock(Date.parse(`${value}Z`), timeZone);
  }

  throw new ToolError(
    `${name} must be a date like 2026-12-15 or a datetime like 2026-12-15T09:00.`,
  );
}

/** The instant when clocks in `timeZone` show `wall`, a wall-clock time held as if it were UTC. */
function fromWallClock(wall: number, timeZone: string): number {
  const at = new Date(wall);

  return (
    startOfDayIn(
      timeZone,
      at.getUTCFullYear(),
      at.getUTCMonth(),
      at.getUTCDate(),
      at.getUTCHours(),
    ) +
    (wall % 3_600_000)
  );
}

function resolveArgs(
  { range, from, to }: RangeArgs,
  timeZone: string,
  now: number,
): ResolvedRange {
  if (range && (from || to)) {
    throw new ToolError("Pass either range, or from and to, not both.");
  }

  const today = todayIn(timeZone, now);

  if (range === "today" || range === "yesterday") {
    const day =
      range === "today"
        ? today
        : todayIn(timeZone, instant("from", today, timeZone) - 1);

    return resolveRange("custom", { from: day, to: day }, timeZone);
  }

  if (!from) {
    if (to) {
      throw new ToolError("to needs a from.");
    }

    return resolveRange(range ?? "7d", {}, timeZone, now);
  }

  const start = instant("from", from, timeZone);
  const end = to
    ? instant("to", to, timeZone)
    : isDate(from)
      ? instant("to", today, timeZone)
      : now;

  if (end <= start) {
    throw new ToolError("to must be after from.");
  }

  // Whole days: the dashboard's custom range, whose previous period keeps local midnights.
  if (isDate(from) && (!to || isDate(to))) {
    return resolveRange("custom", { from, to: to ?? today }, timeZone);
  }

  return {
    range: iso(start, end),
    previous: iso(start - (end - start), start),
  };
}

const iso = (from: number, to: number): DateRange => ({
  from: new Date(from).toISOString(),
  to: new Date(to).toISOString(),
});

/** The same wall-clock range `days` earlier. */
export function shift(
  range: DateRange,
  days: number,
  timeZone: string,
): DateRange {
  const back = (value: string) => {
    const at = Date.parse(value);

    return fromWallClock(
      at + offsetIn(timeZone, at) - days * 86_400_000,
      timeZone,
    );
  };

  return iso(back(range.from), back(range.to));
}

/** `2026-12-15T00:00:00+01:00`: what clocks in `timeZone` show, with the offset. */
export function localTime(at: number, timeZone: string): string {
  const offset = offsetIn(timeZone, at);
  const minutes = Math.abs(offset) / 60_000;
  const pad = (n: number) => String(Math.floor(n)).padStart(2, "0");

  return `${new Date(at + offset).toISOString().slice(0, 19)}${offset < 0 ? "-" : "+"}${pad(minutes / 60)}:${pad(minutes % 60)}`;
}

/** How results name the period they cover. */
export function describePeriod(
  range: DateRange,
  timeZone: string,
  now: number,
) {
  return {
    from: localTime(Date.parse(range.from), timeZone),
    toExclusive: localTime(Date.parse(range.to), timeZone),
    timeZone,
    /** False while the period is still running, so its totals will grow. */
    complete: Date.parse(range.to) <= now,
  };
}

/** Whether a filter matches only custom events, which leaves out every pageview. */
export const dropsPageviews = (args: FilterArgs = []) =>
  args.some(
    ({ field, op }) =>
      (field === "event" || field.startsWith(PROP_FILTER_PREFIX)) &&
      (op === "is" || op === "contains"),
  );

function toFilters(args: FilterArgs = []): Filters {
  const filters: Filters = {};

  for (const { field, op, values } of args) {
    if (filters[field]) {
      throw new ToolError(
        `Use one filter per field: ${field} is there twice. Put all its values in one filter.`,
      );
    }

    filters[field] = { op, values };
  }

  return filters;
}

/** Turns a tool's range and filter arguments into a query, checked like the dashboard's own. */
export function toQuery(
  website: Pick<Website, "id" | "timezone">,
  args: RangeArgs & { filters?: FilterArgs },
  now = Date.now(),
) {
  const timeZone = safeTimeZone(website.timezone);
  const resolved = resolveArgs(args, timeZone, now);
  const parsed = rangeInputSchema.safeParse({
    websiteId: website.id,
    ...resolved.range,
    filters: toFilters(args.filters),
  });

  if (!parsed.success) {
    throw new ToolError(parsed.error.issues.map((i) => i.message).join(". "));
  }

  return {
    query: toRange(parsed.data),
    ...resolved,
    timeZone,
    period: describePeriod(resolved.range, timeZone, now),
  };
}

/** A ratio as a percentage with one decimal. */
export const percent = (ratio: number) => Math.round(ratio * 1000) / 10;
