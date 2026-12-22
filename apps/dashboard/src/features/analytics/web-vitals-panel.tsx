import { keepPreviousData, useQuery } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { QueryError } from "@/components/query-error";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { formatNumber } from "@/lib/format";
import { orpc } from "@/lib/orpc-client";
import { cn } from "@/lib/utils";
import { useAnalyticsFilters } from "./hooks/use-analytics-filters";

export const METRICS = {
  LCP: {
    label: "Largest Contentful Paint",
    good: 2500,
    poor: 4000,
    unit: "ms",
  },
  INP: { label: "Interaction to Next Paint", good: 200, poor: 500, unit: "ms" },
  CLS: { label: "Cumulative Layout Shift", good: 0.1, poor: 0.25, unit: "" },
  TTFB: { label: "Time to First Byte", good: 800, poor: 1800, unit: "ms" },
} as const;

export type Metric = keyof typeof METRICS;

export function formatVital(metric: Metric, value: number): string {
  return metric === "CLS" ? value.toFixed(3) : `${Math.round(value)} ms`;
}

export function ratingClass(metric: string, value: number): string {
  const thresholds = (
    METRICS as Partial<Record<string, (typeof METRICS)[Metric]>>
  )[metric];

  // A metric this dashboard doesn't know yet is shown unrated.
  if (!thresholds) {
    return "";
  }

  const { good, poor } = thresholds;

  return value <= good
    ? "text-brand"
    : value <= poor
      ? "text-warning"
      : "text-destructive";
}

/** `children` go between the scores and the pages: the share page passes none. */
export function WebVitalsPanel({
  enabled,
  children,
}: {
  enabled: boolean;
  children?: ReactNode;
}) {
  const { queryInput } = useAnalyticsFilters();
  const { data, isPending, isPlaceholderData, error } = useQuery({
    ...orpc.analytics.webVitals.queryOptions({ input: queryInput }),
    // A skeleton on every new range or filter would unmount `children` and lose their state.
    placeholderData: keepPreviousData,
  });
  const stale = isPlaceholderData && "opacity-60";

  if (isPending) {
    return <Skeleton className="h-64" />;
  }

  if (error && !data) {
    return <QueryError error={error} />;
  }

  if (!data || data.summary.length === 0) {
    return (
      <Card>
        <CardContent className="text-muted-foreground py-10 text-center text-sm">
          {enabled
            ? data?.unsupportedFilter
              ? "Web Vitals can only be filtered by page, browser, device and country."
              : "No Web Vitals collected in this period yet."
            : 'Web Vitals are off for this website. Enable them in Settings and add data-web-vitals="true" to the snippet.'}
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="grid gap-6">
      <div className={cn("grid gap-6 @xl:grid-cols-2 @5xl:grid-cols-4", stale)}>
        {data.summary.map((s) => {
          const metric = s.metric as Metric;
          const total = Math.max(1, s.samples);

          return (
            <Card key={s.metric}>
              <CardContent className="grid gap-3">
                <div className="text-muted-foreground text-sm font-medium">
                  {METRICS[metric]?.label ?? s.metric} · p75
                </div>
                <div
                  className={cn(
                    "tabular text-3xl font-semibold tracking-tight",
                    ratingClass(s.metric, s.p75),
                  )}
                >
                  {formatVital(metric, s.p75)}
                </div>
                <div
                  className="flex h-2 gap-0.5 overflow-hidden rounded-full"
                  aria-label="Rating distribution"
                >
                  <span
                    className="bg-brand"
                    style={{ width: `${(s.good / total) * 100}%` }}
                  />
                  <span
                    className="bg-warning"
                    style={{ width: `${(s.needsImprovement / total) * 100}%` }}
                  />
                  <span
                    className="bg-destructive"
                    style={{ width: `${(s.poor / total) * 100}%` }}
                  />
                </div>
                <div className="text-muted-foreground text-xs">
                  {formatNumber(s.samples)} samples
                </div>
              </CardContent>
            </Card>
          );
        })}
      </div>
      {children}
      <Card className={cn(stale)}>
        <CardHeader>
          <CardTitle>p75 by page</CardTitle>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Page</TableHead>
                <TableHead>Metric</TableHead>
                <TableHead className="text-right">p75</TableHead>
                <TableHead className="text-right">Samples</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {data.pages.map((p) => (
                <TableRow key={`${p.path}-${p.metric}`}>
                  <TableCell className="font-mono text-xs">{p.path}</TableCell>
                  <TableCell>{p.metric}</TableCell>
                  <TableCell
                    className={cn("text-right", ratingClass(p.metric, p.p75))}
                  >
                    {formatVital(p.metric as Metric, p.p75)}
                  </TableCell>
                  <TableCell className="text-right">
                    {formatNumber(p.samples)}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
}
