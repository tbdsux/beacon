import type { VitalChange, VitalVerdict } from "@beacon/db-clickhouse";
import { formatPercent } from "@/lib/format";

const list = new Intl.ListFormat("en", { type: "conjunction" });

/** One sentence on what the deploy did, and the verdict that colors it. */
export function headline(
  title: string,
  summary: VitalChange[],
  routes: (VitalChange & { path: string })[],
): { text: string; verdict: VitalVerdict } {
  const named = (verdict: VitalVerdict) =>
    summary.filter((s) => s.verdict === verdict).map((s) => s.metric);
  const worse = named("worse");
  const better = named("better");

  if (worse.length > 0) {
    const rest =
      better.length > 0 ? `, while ${list.format(better)} got better` : "";

    return {
      text: `${list.format(worse)} got worse after ${title}${rest}`,
      verdict: "worse",
    };
  }

  // Routes come worst first. One can get worse while the rest of the site hides it.
  const route = routes.find((r) => r.verdict === "worse");

  if (route) {
    return {
      text: `${route.metric} got worse on ${route.path} after ${title}, but not overall`,
      verdict: "worse",
    };
  }

  if (better.length > 0) {
    return {
      text: `${list.format(better)} got better after ${title}`,
      verdict: "better",
    };
  }

  return summary.some((s) => s.verdict === "same")
    ? { text: `No clear change after ${title}`, verdict: "same" }
    : { text: `Not enough data to judge ${title}`, verdict: "insufficient" };
}

/** "+25%", or "+0.120" for CLS and from zero, where a percentage says little; null without data. */
export function formatChange(change: VitalChange): string | null {
  const { metric, before, after, verdict } = change;

  if (before === null || after === null || verdict === "insufficient") {
    return null;
  }

  const diff = after - before;
  const sign = diff < 0 ? "−" : "+";

  if (metric === "CLS") {
    return `${sign}${Math.abs(diff).toFixed(3)}`;
  }

  return before === 0
    ? `${sign}${Math.round(Math.abs(diff))} ms`
    : `${sign}${formatPercent(Math.abs(diff) / before)}`;
}

/** Length of a comparison window in its largest unit: "7 days", "5 hours", "40 minutes". */
export function formatSpan(ms: number): string {
  if (ms < 60_000) {
    return "less than a minute";
  }

  const [value, unit] =
    ms >= 2 * 86_400_000
      ? [ms / 86_400_000, "day"]
      : ms >= 2 * 3_600_000
        ? [ms / 3_600_000, "hour"]
        : [ms / 60_000, "minute"];
  const n = Math.round(value);

  return `${n} ${unit}${n === 1 ? "" : "s"}`;
}
