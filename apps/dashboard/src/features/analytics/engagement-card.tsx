import { useQuery } from "@tanstack/react-query";
import { QueryError } from "@/components/query-error";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { formatDuration, formatPercent } from "@/lib/format";
import { orpc } from "@/lib/orpc-client";
import { useAnalyticsFilters } from "./hooks/use-analytics-filters";

const ROW = "grid grid-cols-[1fr_4.5rem_4.5rem] items-center gap-2 px-3";

/** How long the most viewed pages are in use and how far they are scrolled, per pageview. */
export function EngagementCard() {
  const { queryInput, setFilter } = useAnalyticsFilters();
  const { data, isPending, error } = useQuery(
    orpc.analytics.engagement.queryOptions({ input: queryInput }),
  );

  return (
    <Card className="gap-0 overflow-hidden py-0">
      <CardHeader className="border-b px-6 [.border-b]:pb-0">
        <CardTitle className="flex h-8 items-center text-sm font-medium">
          Page engagement
        </CardTitle>
      </CardHeader>
      <CardContent className="grid gap-0.5 p-3">
        <div
          className={`${ROW} text-muted-foreground pb-1.5 text-xs font-medium tracking-wide uppercase`}
        >
          <span>Page</span>
          <span className="text-right">Avg. time</span>
          <span className="text-right">Scroll</span>
        </div>
        {isPending && <Skeleton className="h-72" />}
        {error && !data && <QueryError error={error} />}
        {data?.length === 0 && (
          <p className="text-muted-foreground py-16 text-center text-sm">
            No data for this period
          </p>
        )}
        {data?.map((row) => (
          <button
            key={row.path}
            type="button"
            className={`${ROW} hover:bg-muted h-9 rounded-lg text-left text-sm transition-colors`}
            onClick={() => setFilter("path", { op: "is", values: [row.path] })}
          >
            <span className="truncate" title={row.path}>
              {row.path}
            </span>
            <span className="tabular text-right font-medium">
              {row.avgTime === null ? "–" : formatDuration(row.avgTime)}
            </span>
            <span className="tabular text-right font-medium">
              {row.avgScroll === null
                ? "–"
                : formatPercent(row.avgScroll / 100)}
            </span>
          </button>
        ))}
      </CardContent>
    </Card>
  );
}
