import type { DateRange } from "@/features/analytics/date-range";
import type { RETENTION_PERIODS } from "@/lib/schemas/analytics";

export type RetentionPeriod = (typeof RETENTION_PERIODS)[number];

const DAY_MS = 86_400_000;

/** A period that gives the range a readable number of cohorts, until the user picks one. */
export function defaultPeriod({ from, to }: DateRange): RetentionPeriod {
  // Rounded: a range over a clock change is an hour longer or shorter than its days.
  const days = Math.round((Date.parse(to) - Date.parse(from)) / DAY_MS);

  return days <= 14 ? "day" : days <= 120 ? "week" : "month";
}

const FORMATS: Record<RetentionPeriod, Intl.DateTimeFormat> = {
  day: new Intl.DateTimeFormat("en", {
    timeZone: "UTC",
    weekday: "short",
    month: "short",
    day: "numeric",
  }),
  week: new Intl.DateTimeFormat("en", {
    timeZone: "UTC",
    month: "short",
    day: "numeric",
  }),
  month: new Intl.DateTimeFormat("en", {
    timeZone: "UTC",
    month: "short",
    year: "numeric",
  }),
};

/** "Tue, Dec 1", "Nov 30 – Dec 6" or "Dec 2026". `start` is a calendar date, so it prints as UTC. */
export function cohortLabel(period: RetentionPeriod, start: string): string {
  const from = Date.parse(start);

  return period === "week"
    ? FORMATS.week.formatRange(from, from + 6 * DAY_MS)
    : FORMATS[period].format(from);
}

/**
 * Colour steps for a cell's share. Fixed rather than relative to the table, so a colour means the
 * same on every site and range. Text stays at 4.5:1 or more on each one in light and dark.
 */
export const SHADES = [
  { below: 0.1, label: "Under 10%", className: "bg-brand/10" },
  { below: 0.2, label: "10–20%", className: "bg-brand/25" },
  { below: 0.4, label: "20–40%", className: "bg-brand/40" },
  { below: 0.6, label: "40–60%", className: "bg-brand/55" },
  {
    below: Infinity,
    label: "60% or more",
    className: "bg-brand text-background",
  },
] as const;

/** Nobody came back: no fill at all, so zero never looks like a little. */
export function shadeClass(share: number): string {
  return share === 0
    ? "text-muted-foreground"
    : SHADES.find((s) => share < s.below)!.className;
}
