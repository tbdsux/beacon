import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  Line,
  type MouseHandlerDataParam,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { QueryError } from "@/components/query-error";
import { Skeleton } from "@/components/ui/skeleton";
import { formatNumber } from "@/lib/format";
import { orpc } from "@/lib/orpc-client";
import { AddAnnotationDialog } from "./add-annotation-dialog";
import { todayIn } from "./date-range";
import { useAnalyticsFilters } from "./hooks/use-analytics-filters";

const LABELS = {
  hour: { hour: "numeric" },
  day: { month: "short", day: "numeric" },
  month: { month: "short", year: "2-digit" },
} as const;

export function TimeseriesChart({ canManage }: { canManage: boolean }) {
  const {
    queryInput,
    overviewInput,
    previousRange,
    search,
    timeZone,
    setRange,
  } = useAnalyticsFilters();
  const current = useQuery(
    orpc.analytics.timeseries.queryOptions({ input: overviewInput }),
  );
  const previous = useQuery({
    ...orpc.analytics.timeseries.queryOptions({
      input: { ...overviewInput, ...previousRange },
    }),
    enabled: search.compare,
  });
  const annotations = useQuery(
    orpc.annotations.list.queryOptions({
      input: {
        websiteId: queryInput.websiteId,
        from: queryInput.from,
        to: queryInput.to,
      },
    }),
  );

  const data = useMemo(() => {
    // The previous period spans as many site-local buckets as this one, so index i lines up.
    const prior =
      search.compare && previous.data?.granularity === current.data?.granularity
        ? previous.data?.points
        : undefined;

    return (
      current.data?.points.map((p, i) => ({
        ...p,
        previous: prior?.[i]?.visitors,
      })) ?? []
    );
  }, [current.data, previous.data, search.compare]);
  // Early in the range only one bucket has a value: no line to draw yet, so show the point.
  const dot = data.filter((p) => p.visitors !== null).length === 1;

  const markers = useMemo(() => {
    const points = current.data?.points ?? [];
    const bucketOf = (iso: string) => {
      // Points are site-local bucket starts; pick the last bucket starting at or before the annotation.
      const local = new Date(iso).toLocaleString("sv-SE", { timeZone });
      const key = local.replace(" ", "T");

      return points.findLastIndex((p) => p.t <= key);
    };

    return (annotations.data ?? []).map((a) => {
      const i = bucketOf(a.occurredAt.toISOString());

      return {
        id: a.id,
        title: a.title,
        x: points[i]?.t,
        // Labels on the right half grow leftward so the plot edge doesn't clip them.
        position:
          i > (points.length - 1) / 2 ? "insideTopRight" : "insideTopLeft",
      } as const;
    });
  }, [annotations.data, current.data, timeZone]);

  // Buckets are site-local wall-clock times without an offset. Reading and printing them as UTC
  // shows them unchanged; local parsing would bend them around the browser's own DST jumps.
  const format = (t: string) =>
    new Date(`${t}Z`).toLocaleString("en", {
      ...LABELS[current.data?.granularity ?? "day"],
      timeZone: "UTC",
    });

  // Clicking a bucket narrows the range to its day, or to its month on a monthly chart.
  const drillDown = ({ activeLabel }: MouseHandlerDataParam) => {
    if (typeof activeLabel !== "string") {
      return;
    }

    const from = activeLabel.slice(0, 10);

    if (current.data?.granularity !== "month") {
      setRange("custom", { from, to: from });

      return;
    }

    // Day 0 of the next month is this month's last day; a running month stops at today.
    const end = new Date(
      Date.UTC(Number(from.slice(0, 4)), Number(from.slice(5, 7)), 0),
    )
      .toISOString()
      .slice(0, 10);
    const today = todayIn(timeZone);

    setRange("custom", { from, to: end < today ? end : today });
  };

  return (
    <div className="px-2 pt-4 pb-3 @5xl:px-3">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 px-3">
        <div className="text-muted-foreground flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
          <LegendItem className="bg-chart-1">Visitors</LegendItem>
          <LegendItem className="bg-chart-1/40">Pageviews</LegendItem>
          {search.compare && (
            <LegendItem className="bg-chart-2">Previous period</LegendItem>
          )}
        </div>
        {canManage && <AddAnnotationDialog websiteId={queryInput.websiteId} />}
      </div>
      <div className="tabular h-72 @5xl:h-80">
        {!current.data ? (
          current.isError ? (
            <QueryError error={current.error} />
          ) : (
            <Skeleton className="h-full" />
          )
        ) : (
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart
              data={data}
              margin={{ left: 0, right: 12, top: 8 }}
              onClick={drillDown}
              // Focus makes Recharts activate the first point for keyboard users, so a mouse focus
              // would turn a click outside the plot into a drill-down into the first bucket.
              onMouseDown={(_, e) => e.preventDefault()}
              className="cursor-pointer"
            >
              <defs>
                <linearGradient id="fillVisitors" x1="0" y1="0" x2="0" y2="1">
                  <stop
                    offset="0%"
                    stopColor="var(--chart-1)"
                    stopOpacity={0.35}
                  />
                  <stop
                    offset="100%"
                    stopColor="var(--chart-1)"
                    stopOpacity={0}
                  />
                </linearGradient>
              </defs>
              <CartesianGrid
                vertical={false}
                stroke="var(--border)"
                strokeDasharray="3 3"
              />
              <XAxis
                dataKey="t"
                tickFormatter={format}
                tickLine={false}
                axisLine={false}
                minTickGap={24}
                fontSize={12}
                stroke="var(--muted-foreground)"
              />
              <YAxis
                width={44}
                tickLine={false}
                axisLine={false}
                fontSize={12}
                tickFormatter={(n: number) => formatNumber(n)}
                stroke="var(--muted-foreground)"
              />
              <Tooltip
                labelFormatter={(t) => format(t as string)}
                cursor={{
                  stroke: "var(--muted-foreground)",
                  strokeOpacity: 0.4,
                }}
                contentStyle={{
                  background: "var(--popover)",
                  border: "1px solid var(--border)",
                  borderRadius: 10,
                  fontSize: 12,
                  boxShadow: "0 8px 24px rgb(0 0 0 / 0.12)",
                }}
                labelStyle={{ color: "var(--foreground)", fontWeight: 600 }}
              />
              <Area
                type="monotone"
                dataKey="pageviews"
                name="Pageviews"
                stroke="var(--chart-1)"
                strokeOpacity={0.5}
                fill="none"
                strokeWidth={1.5}
                dot={dot}
                isAnimationActive={false}
              />
              <Area
                type="monotone"
                dataKey="visitors"
                name="Visitors"
                stroke="var(--chart-1)"
                fill="url(#fillVisitors)"
                strokeWidth={2.5}
                dot={dot}
                activeDot={{ r: 4, strokeWidth: 2, stroke: "var(--card)" }}
                isAnimationActive={false}
              />
              {search.compare && (
                <Line
                  type="monotone"
                  dataKey="previous"
                  name="Visitors (previous)"
                  stroke="var(--chart-2)"
                  strokeDasharray="4 4"
                  dot={false}
                  isAnimationActive={false}
                />
              )}
              {markers.map(
                (m) =>
                  m.x && (
                    <ReferenceLine
                      key={m.id}
                      x={m.x}
                      stroke="var(--chart-5)"
                      strokeDasharray="3 3"
                      label={{
                        value: m.title,
                        position: m.position,
                        fontSize: 11,
                        fill: "var(--chart-5)",
                      }}
                    />
                  ),
              )}
            </AreaChart>
          </ResponsiveContainer>
        )}
      </div>
    </div>
  );
}

function LegendItem({
  className,
  children,
}: {
  className: string;
  children: string;
}) {
  return (
    <span className="flex items-center gap-2">
      <span className={`size-2.5 rounded-full ${className}`} aria-hidden />
      {children}
    </span>
  );
}
