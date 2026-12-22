import type { RevenueMetricType } from "@beacon/shared";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { QueryError } from "@/components/query-error";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  BreakdownRows,
  type BreakdownTab,
} from "@/features/analytics/breakdown-card";
import { DeltaBadge } from "@/features/analytics/delta-badge";
import { useAnalyticsFilters } from "@/features/analytics/hooks/use-analytics-filters";
import { formatMoney, formatNumber } from "@/lib/format";
import { orpc } from "@/lib/orpc-client";

type RevenueTab = BreakdownTab<RevenueMetricType>;

const CARDS: [RevenueTab, ...RevenueTab[]][] = [
  [
    { type: "channels", label: "Channels", filter: "channel" },
    { type: "referrers", label: "Referrers", filter: "referrer" },
  ],
  [
    { type: "utmSource", label: "UTM source", filter: "utmSource" },
    { type: "utmMedium", label: "Medium", filter: "utmMedium" },
    { type: "utmCampaign", label: "Campaign", filter: "utmCampaign" },
    { type: "utmTerm", label: "Term", filter: "utmTerm" },
    { type: "utmContent", label: "Content", filter: "utmContent" },
  ],
  [
    { type: "pages", label: "Pages", filter: "path" },
    { type: "entry", label: "Entry", filter: "path" },
  ],
];

export function RevenuePanel() {
  const { queryInput, previousRange, search } = useAnalyticsFilters();
  const [picked, setPicked] = useState<string | null>(null);
  // Held here because the cards unmount while a new range or filter loads.
  const [active, setActive] = useState(() => CARDS.map((tabs) => tabs[0].type));
  const { data, error } = useQuery(
    orpc.revenue.totals.queryOptions({ input: queryInput }),
  );
  const previous = useQuery({
    ...orpc.revenue.totals.queryOptions({
      input: { ...queryInput, ...previousRange },
    }),
    enabled: search.compare,
  });

  if (!data) {
    return error ? <QueryError error={error} /> : <Skeleton className="h-64" />;
  }

  // A currency picked for another range or filter falls back to the most used one.
  const currency = (data.find((r) => r.currency === picked) ?? data[0])
    ?.currency;

  if (!currency) {
    return (
      <Card>
        <CardContent className="text-muted-foreground py-10 text-center text-sm">
          No revenue in this period. Send it with a custom event:{" "}
          <code className="font-mono">
            beacon.track(&quot;purchase&quot;, {"{"} revenue: 49.9, currency:
            &quot;EUR&quot; {"}"})
          </code>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="grid gap-6">
      {previous.error && <QueryError error={previous.error} />}
      <div className="grid gap-6 @xl:grid-cols-2 @5xl:grid-cols-4">
        {data.map((r) => {
          const before = search.compare
            ? previous.data?.find((p) => p.currency === r.currency)
            : undefined;

          return (
            <Card key={r.currency}>
              <CardContent className="grid gap-2">
                <div className="text-muted-foreground text-sm font-medium">
                  Revenue · {r.currency}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="tabular text-3xl font-semibold tracking-tight">
                    {formatMoney(r.revenue, r.currency)}
                  </span>
                  {before && (
                    <DeltaBadge
                      current={r.revenue}
                      previous={before.revenue}
                      format={(n) => formatMoney(n, r.currency)}
                    />
                  )}
                </div>
                <div className="text-muted-foreground text-xs">
                  {formatNumber(r.count)} {r.count === 1 ? "event" : "events"}
                </div>
              </CardContent>
            </Card>
          );
        })}
      </div>
      {data.length > 1 && (
        <Tabs value={currency} onValueChange={(v) => setPicked(v as string)}>
          <TabsList aria-label="Currency of the breakdowns">
            {data.map((r) => (
              <TabsTrigger
                key={r.currency}
                value={r.currency}
                className="flex-none px-3"
              >
                {r.currency}
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>
      )}
      <div className="grid gap-6 @4xl:grid-cols-2 @[110rem]:grid-cols-3">
        {CARDS.map((tabs, i) => (
          <RevenueCard
            key={tabs[0].type}
            tabs={tabs}
            tab={tabs.find((t) => t.type === active[i]) ?? tabs[0]}
            onTabChange={(type) => setActive((prev) => prev.with(i, type))}
            currency={currency}
          />
        ))}
      </div>
    </div>
  );
}

function RevenueCard({
  tabs,
  tab,
  onTabChange,
  currency,
}: {
  tabs: RevenueTab[];
  tab: RevenueTab;
  onTabChange: (type: RevenueMetricType) => void;
  currency: string;
}) {
  const { queryInput } = useAnalyticsFilters();
  const { data, isPending, error } = useQuery(
    orpc.revenue.breakdown.queryOptions({
      input: { ...queryInput, type: tab.type, currency, limit: 10 },
    }),
  );

  return (
    <BreakdownRows
      tabs={tabs}
      tab={tab}
      onTabChange={onTabChange}
      rows={data}
      isPending={isPending}
      error={error}
      size={(row) => row.revenue}
      columns={[
        { label: "Events", cell: (row) => formatNumber(row.count) },
        {
          label: "Revenue",
          cell: (row) => formatMoney(row.revenue, currency),
          className: "w-32",
        },
      ]}
    />
  );
}
