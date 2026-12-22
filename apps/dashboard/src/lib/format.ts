const compact = new Intl.NumberFormat("en", {
  notation: "compact",
  maximumFractionDigits: 1,
});
const whole = new Intl.NumberFormat("en");

export function formatNumber(n: number, exact = false): string {
  return exact || n < 10_000 ? whole.format(Math.round(n)) : compact.format(n);
}

export function formatPercent(ratio: number): string {
  return `${(ratio * 100).toFixed(ratio < 0.1 && ratio > 0 ? 1 : 0)}%`;
}

export function formatDuration(seconds: number): string {
  const s = Math.round(seconds);

  if (s < 60) {
    return `${s}s`;
  }

  const m = Math.floor(s / 60);

  return m < 60
    ? `${m}m ${String(s % 60).padStart(2, "0")}s`
    : `${Math.floor(m / 60)}h ${m % 60}m`;
}

/** `currency` must look like an ISO 4217 code; one Intl has no symbol for shows as the code. */
export function formatMoney(amount: number, currency: string): string {
  return new Intl.NumberFormat("en", { style: "currency", currency }).format(
    amount,
  );
}

/** Relative change, or null when there is no baseline. */
export function delta(current: number, previous: number): number | null {
  return previous === 0 ? null : (current - previous) / Math.abs(previous);
}

const regionNames = new Intl.DisplayNames(["en"], { type: "region" });

export function countryLabel(code: string): string {
  if (!/^[A-Z]{2}$/.test(code)) {
    return code || "Unknown";
  }

  const flag = String.fromCodePoint(
    ...[...code].map((c) => 0x1f1a5 + c.charCodeAt(0)),
  );

  return `${flag} ${regionNames.of(code) ?? code}`;
}

/** A calendar day (`YYYY-MM-DD`), read as is: it belongs to no timezone. */
export function formatDay(day: string): string {
  return new Date(day).toLocaleDateString("en", {
    dateStyle: "medium",
    timeZone: "UTC",
  });
}
