export const RANGE_PRESETS = {
  "24h": "Last 24 hours",
  "7d": "Last 7 days",
  "30d": "Last 30 days",
  "90d": "Last 90 days",
  "12mo": "Last 12 months",
  custom: "Custom range",
} as const;

export type RangePreset = keyof typeof RANGE_PRESETS;

export interface DateRange {
  from: string;
  to: string;
}

export interface ResolvedRange {
  range: DateRange;
  /** The period right before `range`, the same number of hours, days or months long. */
  previous: DateRange;
}

const DAY = 24 * 3_600_000;

type Day = [year: number, month: number, day: number];

/** UTC offset of `timeZone` at instant `at`, in ms. */
export function offsetIn(timeZone: string, at: number): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "numeric",
    day: "numeric",
    hour: "numeric",
    minute: "numeric",
    second: "numeric",
  }).formatToParts(at);
  const get = (type: Intl.DateTimeFormatPartTypes) =>
    Number(parts.find((p) => p.type === type)?.value);
  const wall = Date.UTC(
    get("year"),
    get("month") - 1,
    get("day"),
    get("hour"),
    get("minute"),
    get("second"),
  );

  return wall - Math.floor(at / 1000) * 1000;
}

/**
 * UTC instant where day `y-m-d` (or hour `h` of it) starts in `timeZone`. `m` is 0-based; `m`/`d`/`h`
 * may overflow like `Date.UTC`.
 */
export function startOfDayIn(
  timeZone: string,
  y: number,
  m: number,
  d: number,
  h = 0,
): number {
  const wall = Date.UTC(y, m, d, h);
  const first = wall - offsetIn(timeZone, wall);
  const candidates = [first, wall - offsetIn(timeZone, first)];
  const exact = candidates.filter((t) => t + offsetIn(timeZone, t) === wall);

  // No exact match means a DST jump skips this wall time: it starts at the later candidate.
  return exact.length > 0 ? Math.min(...exact) : Math.max(...candidates);
}

/** `timeZone` if this browser's Intl knows it, else UTC, so an unknown zone can't crash a render. */
export function safeTimeZone(timeZone: string): string {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone });

    return timeZone;
  } catch {
    return "UTC";
  }
}

/** Today's date (`YYYY-MM-DD`) in `timeZone`. */
export function todayIn(timeZone: string, now = Date.now()): string {
  return new Date(now + offsetIn(timeZone, now)).toISOString().slice(0, 10);
}

function parseDay(value: string | undefined): Day | undefined {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value ?? "");

  return match
    ? [Number(match[1]), Number(match[2]) - 1, Number(match[3])]
    : undefined;
}

const utcDay = ([y, m, d]: Day) => Date.UTC(y, m, d);

/**
 * Resolves a preset to ISO bounds on the site's calendar (`timeZone`). Bounds snap to hour/day/month
 * edges so query keys stay stable between renders.
 */
export function resolveRange(
  preset: RangePreset,
  custom: { from?: string; to?: string },
  timeZone: string,
  now = Date.now(),
): ResolvedRange {
  const offset = offsetIn(timeZone, now);
  const today = new Date(now + offset);
  const [y, m, d] = [
    today.getUTCFullYear(),
    today.getUTCMonth(),
    today.getUTCDate(),
  ];
  const span = (from: number, to: number) => ({
    from: new Date(from).toISOString(),
    to: new Date(to).toISOString(),
  });
  // `n` whole site-local days ending where day `end` starts.
  const days = ([ey, em, ed]: Day, n: number): ResolvedRange => {
    const at = (back: number) => startOfDayIn(timeZone, ey, em, ed - back);

    return { range: span(at(n), at(0)), previous: span(at(2 * n), at(n)) };
  };

  if (preset === "24h") {
    // 24 site-local hours ending at the next full hour on the site's clock (not a UTC hour in
    // half-hour zones). Both windows cover the same wall-clock hours, so buckets line up across DST.
    const at = (back: number) =>
      startOfDayIn(timeZone, y, m, d - back, today.getUTCHours() + 1);

    return { range: span(at(1), at(0)), previous: span(at(2), at(1)) };
  }

  if (preset === "12mo") {
    const month = (back: number) => startOfDayIn(timeZone, y, m + 1 - back, 1);

    return {
      range: span(month(12), month(0)),
      previous: span(month(24), month(12)),
    };
  }

  if (preset !== "custom") {
    return days([y, m, d + 1], Number.parseInt(preset, 10));
  }

  const from = parseDay(custom.from);
  const to = parseDay(custom.to);

  if (!from || !to) {
    return resolveRange("7d", {}, timeZone, now);
  }

  // Reversed bounds still mean the days between them.
  const [first, last] = utcDay(from) <= utcDay(to) ? [from, to] : [to, from];

  return days(
    [last[0], last[1], last[2] + 1],
    (utcDay(last) - utcDay(first)) / DAY + 1,
  );
}
