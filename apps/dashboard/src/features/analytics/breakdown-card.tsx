import {
  PROP_FILTER_PREFIX,
  type FilterField,
  type MetricType,
} from "@beacon/shared";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { QueryError } from "@/components/query-error";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { countryLabel, formatNumber } from "@/lib/format";
import { orpc } from "@/lib/orpc-client";
import { useAnalyticsFilters } from "./hooks/use-analytics-filters";

export interface BreakdownTab {
  type: MetricType;
  label: string;
  /** Clicking a row filters the dashboard by this key. */
  filter?: FilterField;
}

const LABELERS: Partial<Record<MetricType, (v: string) => string>> = {
  countries: countryLabel,
};

export function BreakdownCard({
  tabs,
}: {
  tabs: [BreakdownTab, ...BreakdownTab[]];
}) {
  const [active, setActive] = useState(tabs[0].type);
  const tab = tabs.find((t) => t.type === active) ?? tabs[0];
  const { queryInput, shared, setFilter } = useAnalyticsFilters();
  const { data, isPending, error } = useQuery(
    orpc.analytics.metrics.queryOptions({
      input: { ...queryInput, type: tab.type, limit: 10 },
    }),
  );
  const max = Math.max(1, ...(data ?? []).map((r) => r.visitors));
  const label = LABELERS[tab.type] ?? ((v: string) => v);
  // The server refuses event property filters from share links.
  const filter =
    shared && tab.filter?.startsWith(PROP_FILTER_PREFIX)
      ? undefined
      : tab.filter;

  return (
    <Card className="gap-0 overflow-hidden py-0">
      <CardHeader className="overflow-x-auto border-b px-4 [.border-b]:pb-0">
        <Tabs value={active} onValueChange={(v) => setActive(v as MetricType)}>
          <TabsList variant="line" className="h-11 gap-1 p-0">
            {tabs.map((t) => (
              <TabsTrigger
                key={t.type}
                value={t.type}
                className="flex-none px-2.5 group-data-[orientation=horizontal]/tabs:after:bottom-0"
              >
                {t.label}
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>
      </CardHeader>
      <CardContent className="grid grid-cols-1 gap-0.5 p-3">
        <div className="text-muted-foreground flex justify-between px-3 pb-1.5 text-xs font-medium tracking-wide uppercase">
          <span>{tab.label}</span>
          <span>Visitors</span>
        </div>
        {isPending && <Skeleton className="h-72" />}
        {error && !data && <QueryError error={error} />}
        {data?.length === 0 && (
          <p className="text-muted-foreground py-16 text-center text-sm">
            No data for this period
          </p>
        )}
        {data?.map((row) => {
          const content = (
            <>
              <span
                aria-hidden
                className="bg-brand/10 group-hover:bg-brand/20 absolute inset-y-0 left-0 rounded-lg transition-colors"
                style={{ width: `${(row.visitors / max) * 100}%` }}
              />
              <span className="relative truncate" title={row.value}>
                {label(row.value)}
              </span>
              <span className="tabular relative ml-4 shrink-0 font-medium">
                {formatNumber(row.visitors)}
              </span>
            </>
          );
          const className =
            "group relative flex h-9 items-center justify-between rounded-lg px-3 text-sm";

          return filter ? (
            <button
              key={row.value}
              type="button"
              className={`${className} text-left`}
              onClick={() =>
                setFilter(filter, { op: "is", values: [row.value] })
              }
            >
              {content}
            </button>
          ) : (
            <div key={row.value} className={className}>
              {content}
            </div>
          );
        })}
      </CardContent>
    </Card>
  );
}
