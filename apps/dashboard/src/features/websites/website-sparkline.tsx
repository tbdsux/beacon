import { useQuery } from "@tanstack/react-query";
import { Area, AreaChart, ResponsiveContainer } from "recharts";
import { Skeleton } from "@/components/ui/skeleton";
import { useNow } from "@/hooks/use-now";
import { orpc } from "@/lib/orpc-client";

const HOUR = 3_600_000;

/** Hourly visitors (filled) and pageviews (line) over the last 24 hours. */
export function WebsiteSparkline({ websiteId }: { websiteId: string }) {
  // Whole-hour bounds keep the query key stable within the hour and let ClickHouse use its hourly rollup.
  const to = Math.floor(useNow(HOUR) / HOUR) * HOUR + HOUR;
  const { data, isError } = useQuery(
    orpc.analytics.timeseries.queryOptions({
      input: {
        websiteId,
        from: new Date(to - 24 * HOUR).toISOString(),
        to: new Date(to).toISOString(),
        filters: {},
      },
    }),
  );
  const fill = `spark-${websiteId}`;

  // The card still shows its totals, so a failed chart just drops out.
  if (!data) return isError ? null : <Skeleton className="h-16" />;

  return (
    <div className="h-16" aria-hidden>
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart
          data={data.points}
          margin={{ top: 2, right: 0, bottom: 0, left: 0 }}
        >
          <defs>
            <linearGradient id={fill} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--chart-1)" stopOpacity={0.35} />
              <stop offset="100%" stopColor="var(--chart-1)" stopOpacity={0} />
            </linearGradient>
          </defs>
          <Area
            type="monotone"
            dataKey="pageviews"
            stroke="var(--chart-1)"
            strokeOpacity={0.5}
            fill="none"
            strokeWidth={1.5}
            isAnimationActive={false}
          />
          <Area
            type="monotone"
            dataKey="visitors"
            stroke="var(--chart-1)"
            fill={`url(#${fill})`}
            strokeWidth={2}
            isAnimationActive={false}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}
