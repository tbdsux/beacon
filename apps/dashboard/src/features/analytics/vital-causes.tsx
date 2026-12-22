import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { QueryError } from "@/components/query-error";
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { formatNumber } from "@/lib/format";
import { orpc } from "@/lib/orpc-client";
import { cn } from "@/lib/utils";
import { useAnalyticsFilters } from "./hooks/use-analytics-filters";
import { formatVital, type Metric, ratingClass } from "./web-vitals-panel";

/** What the element behind each score is. */
const CAUSES = {
  LCP: "The largest element, which painted late",
  INP: "The element whose click or key press answered slowest",
  CLS: "The element that moved the most",
} as const;

type CauseMetric = keyof typeof CAUSES;

const INTERACTIONS: Partial<Record<string, string>> = {
  pointer: "Click or tap",
  keyboard: "Key press",
};

/** The elements most often behind needs-improvement and poor scores, per metric and page. */
export function VitalCauses() {
  const { queryInput } = useAnalyticsFilters();
  const [picked, setPicked] = useState<CauseMetric>();
  const { data, error } = useQuery(
    orpc.analytics.vitalCauses.queryOptions({ input: queryInput }),
  );
  const metrics = Object.keys(CAUSES) as CauseMetric[];
  // Opens on a metric that has something to show.
  const metric =
    picked ??
    metrics.find((m) => data?.some((row) => row.metric === m)) ??
    "LCP";
  const causes = data?.filter((row) => row.metric === metric);

  return (
    <Card>
      <CardHeader>
        <CardTitle>Behind the slow scores</CardTitle>
        <CardDescription>{CAUSES[metric]}</CardDescription>
        <CardAction>
          <Tabs
            value={metric}
            onValueChange={(value) => setPicked(value as CauseMetric)}
          >
            <TabsList>
              {metrics.map((m) => (
                <TabsTrigger key={m} value={m}>
                  {m}
                </TabsTrigger>
              ))}
            </TabsList>
          </Tabs>
        </CardAction>
      </CardHeader>
      <CardContent>
        {!causes ? (
          error ? (
            <QueryError error={error} />
          ) : (
            <Skeleton className="h-40" />
          )
        ) : causes.length === 0 ? (
          <p className="text-muted-foreground py-10 text-center text-sm">
            No element was behind a needs-improvement or poor {metric} in this
            period. Pages with an older tracker script do not report elements.
          </p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Element</TableHead>
                <TableHead>Page</TableHead>
                <TableHead className="text-right">p75</TableHead>
                <TableHead className="text-right">Slow page loads</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {causes.map((c) => {
                const detail = c.url || INTERACTIONS[c.interaction];

                return (
                  <TableRow key={`${c.path} ${c.target} ${c.interaction}`}>
                    <TableCell className="min-w-56 whitespace-normal">
                      <div className="font-mono text-xs wrap-anywhere">
                        {c.target}
                      </div>
                      {detail && (
                        <div className="text-muted-foreground mt-0.5 text-xs wrap-anywhere">
                          {detail}
                        </div>
                      )}
                    </TableCell>
                    <TableCell className="font-mono text-xs">
                      {c.path}
                    </TableCell>
                    <TableCell
                      className={cn(
                        "tabular text-right",
                        ratingClass(c.metric, c.p75),
                      )}
                    >
                      {formatVital(c.metric as Metric, c.p75)}
                    </TableCell>
                    <TableCell className="tabular text-right">
                      {formatNumber(c.slow)} of {formatNumber(c.samples)}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        )}
      </CardContent>
    </Card>
  );
}
