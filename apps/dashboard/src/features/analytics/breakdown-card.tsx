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
import { countryLabel, formatNumber, formatPercent } from "@/lib/format";
import { orpc } from "@/lib/orpc-client";
import { cn } from "@/lib/utils";
import { useAnalyticsFilters } from "./hooks/use-analytics-filters";

export interface BreakdownTab<T extends MetricType = MetricType> {
  type: T;
  label: string;
  /** Clicking a row filters the dashboard by this key. */
  filter?: FilterField;
}

export interface BreakdownColumn<Row> {
  label: string;
  /** Spells out a short label on hover. */
  title?: string;
  cell: (row: Row) => string;
  className?: string;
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
  const { overviewInput, goalId } = useAnalyticsFilters();
  const { data, isPending, error } = useQuery(
    orpc.analytics.metrics.queryOptions({
      input: { ...overviewInput, type: tab.type, limit: 10, goalId },
    }),
  );
  type Row = NonNullable<typeof data>[number];
  const columns: BreakdownColumn<Row>[] = [
    { label: "Visitors", cell: (row) => formatNumber(row.visitors) },
  ];

  // Absent without a goal, and when the goal in the URL has been deleted.
  if (data?.[0]?.conversions !== undefined) {
    columns.push(
      {
        label: "Conv.",
        title: "Visitors who completed the goal",
        cell: (row) => formatNumber(row.conversions ?? 0),
        className: "w-14",
      },
      {
        label: "Rate",
        title: "Conversion rate",
        cell: (row) => formatPercent(row.conversionRate ?? 0),
        className: "w-14",
      },
    );
  }

  return (
    <BreakdownRows
      tabs={tabs}
      tab={tab}
      onTabChange={setActive}
      rows={data}
      isPending={isPending}
      error={error}
      size={(row) => row.visitors}
      columns={columns}
    />
  );
}

/** A card of ranked rows with tabs, bars sized by `size`, and rows that filter when clicked. */
export function BreakdownRows<
  T extends MetricType,
  Row extends { value: string },
>({
  tabs,
  tab,
  onTabChange,
  rows,
  isPending,
  error,
  size,
  columns,
}: {
  tabs: BreakdownTab<T>[];
  tab: BreakdownTab<T>;
  onTabChange: (type: T) => void;
  rows: Row[] | undefined;
  isPending: boolean;
  error: Error | null;
  size: (row: Row) => number;
  columns: BreakdownColumn<Row>[];
}) {
  const { shared, setFilter } = useAnalyticsFilters();
  const max = Math.max(1, ...(rows ?? []).map(size));
  const label = LABELERS[tab.type] ?? ((v: string) => v || "(none)");
  // The server refuses event property filters from share links.
  const filter =
    shared && tab.filter?.startsWith(PROP_FILTER_PREFIX)
      ? undefined
      : tab.filter;

  return (
    <Card className="gap-0 overflow-hidden py-0">
      <CardHeader className="overflow-x-auto border-b px-4 [.border-b]:pb-0">
        <Tabs value={tab.type} onValueChange={(v) => onTabChange(v as T)}>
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
        <div className="text-muted-foreground flex px-3 pb-1.5 text-xs font-medium tracking-wide uppercase">
          <span className="mr-auto truncate">{tab.label}</span>
          {columns.map((c) => (
            <span
              key={c.label}
              title={c.title}
              className={cn("w-18 shrink-0 text-right", c.className)}
            >
              {c.label}
            </span>
          ))}
        </div>
        {isPending && <Skeleton className="h-72" />}
        {error && !rows && <QueryError error={error} />}
        {rows?.length === 0 && (
          <p className="text-muted-foreground py-16 text-center text-sm">
            No data for this period
          </p>
        )}
        {rows?.map((row) => {
          const content = (
            <>
              <span
                aria-hidden
                className="bg-brand/10 group-hover:bg-brand/20 absolute inset-y-0 left-0 rounded-lg transition-colors"
                style={{ width: `${(Math.max(0, size(row)) / max) * 100}%` }}
              />
              <span className="relative mr-auto truncate" title={row.value}>
                {label(row.value)}
              </span>
              {columns.map((c) => (
                <span
                  key={c.label}
                  className={cn(
                    "tabular relative w-18 shrink-0 text-right font-medium",
                    c.className,
                  )}
                >
                  {c.cell(row)}
                </span>
              ))}
            </>
          );
          const className =
            "group relative flex h-9 items-center rounded-lg px-3 text-sm";

          // A filter needs a value, so a "(none)" row cannot be picked.
          return filter && row.value ? (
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
