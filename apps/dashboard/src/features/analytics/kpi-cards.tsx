import {
  ArrowDownRight01Icon,
  ArrowUpRight01Icon,
} from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { useQuery } from "@tanstack/react-query";
import { QueryError } from "@/components/query-error";
import { Skeleton } from "@/components/ui/skeleton";
import {
  delta,
  formatDuration,
  formatNumber,
  formatPercent,
} from "@/lib/format";
import { orpc } from "@/lib/orpc-client";
import { cn } from "@/lib/utils";
import { useAnalyticsFilters } from "./hooks/use-analytics-filters";

type Kpi = "pageviews" | "visitors" | "visits" | "bounceRate" | "avgDuration";

const KPIS: {
  key: Kpi;
  label: string;
  format: (n: number) => string;
  lowerIsBetter?: boolean;
}[] = [
  { key: "visitors", label: "Unique visitors", format: (n) => formatNumber(n) },
  { key: "visits", label: "Visits", format: (n) => formatNumber(n) },
  { key: "pageviews", label: "Pageviews", format: (n) => formatNumber(n) },
  {
    key: "bounceRate",
    label: "Bounce rate",
    format: formatPercent,
    lowerIsBetter: true,
  },
  { key: "avgDuration", label: "Visit duration", format: formatDuration },
];

/** The day the clocks go back has 25 hours. */
const LONGEST_DAY_MS = 25 * 3_600_000;

export function KpiCards() {
  const { overviewInput, range } = useAnalyticsFilters();
  const { data, error } = useQuery(
    orpc.analytics.overview.queryOptions({ input: overviewInput }),
  );

  // Imported days only have their own visitor counts, so more than one of them can only be added up.
  const summed =
    data?.imported?.included === true &&
    data.imported.days !== null &&
    Date.parse(range.to) - Date.parse(range.from) > LONGEST_DAY_MS;

  if (!data && error) {
    return (
      <QueryError
        error={error}
        className="rounded-none border-x-0 border-t-0"
      />
    );
  }

  return (
    <div className="bg-border grid grid-cols-2 gap-px border-b @3xl:grid-cols-5">
      {KPIS.map((kpi) => {
        const change = data
          ? delta(data.current[kpi.key], data.previous[kpi.key])
          : null;
        const good =
          change !== null && (kpi.lowerIsBetter ? change < 0 : change > 0);

        return (
          <div
            key={kpi.key}
            className="bg-card px-5 py-4 last:col-span-2 @3xl:last:col-span-1 @5xl:px-6 @5xl:py-5"
          >
            <div className="text-muted-foreground text-sm font-medium">
              {kpi.label}
            </div>
            {data ? (
              <div className="mt-1.5 flex flex-col items-start gap-1 @6xl:flex-row @6xl:items-center @6xl:gap-2">
                <span
                  className="tabular text-2xl font-semibold tracking-tight whitespace-nowrap @5xl:text-3xl"
                  title={
                    summed && kpi.key === "visitors"
                      ? "At most this many: imported days are added up, so people who came back on another day count again."
                      : undefined
                  }
                >
                  {summed && kpi.key === "visitors" && "≤ "}
                  {kpi.format(data.current[kpi.key])}
                </span>
                {change !== null && Math.abs(change) >= 0.005 && (
                  <span
                    className={cn(
                      "tabular inline-flex items-center rounded-full px-1.5 py-0.5 text-xs font-medium",
                      good
                        ? "bg-brand/10 text-brand"
                        : "bg-destructive/10 text-destructive",
                    )}
                    title={`Previous period: ${kpi.format(data.previous[kpi.key])}`}
                  >
                    {change > 0 ? (
                      <HugeiconsIcon
                        strokeWidth={2}
                        icon={ArrowUpRight01Icon}
                        className="size-3"
                      />
                    ) : (
                      <HugeiconsIcon
                        strokeWidth={2}
                        icon={ArrowDownRight01Icon}
                        className="size-3"
                      />
                    )}
                    {formatPercent(Math.abs(change))}
                  </span>
                )}
              </div>
            ) : (
              <Skeleton className="mt-2 h-8 w-24" />
            )}
          </div>
        );
      })}
    </div>
  );
}
