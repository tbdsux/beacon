import { Card } from "@/components/ui/card";
import { GoalSelect } from "@/features/goals/goal-select";
import { BreakdownCard } from "./breakdown-card";
import { EngagementCard } from "./engagement-card";
import { useAnalyticsFilters } from "./hooks/use-analytics-filters";
import { ImportedNotice } from "./imported-notice";
import { KpiCards } from "./kpi-cards";
import { TimeseriesChart } from "./timeseries-chart";

export function OverviewPanel({ canManage }: { canManage: boolean }) {
  const { shared } = useAnalyticsFilters();

  return (
    // Container queries: column counts follow the space left beside the sidebar, not the viewport.
    <div className="@container grid gap-6">
      <Card className="gap-0 overflow-hidden py-0">
        <ImportedNotice />
        <KpiCards />
        <TimeseriesChart canManage={canManage} />
      </Card>
      {!shared && <GoalSelect />}
      <div className="grid gap-6 @4xl:grid-cols-2 @[110rem]:grid-cols-3">
        <BreakdownCard
          tabs={[
            { type: "pages", label: "Pages", filter: "path" },
            { type: "entry", label: "Entry", filter: "path" },
            { type: "exit", label: "Exit", filter: "path" },
            { type: "titles", label: "Titles", filter: "title" },
            { type: "hostnames", label: "Hostnames", filter: "hostname" },
          ]}
        />
        {/* The server refuses this card, 404s and forms from share links. */}
        {!shared && <EngagementCard />}
        <BreakdownCard
          tabs={[
            { type: "channels", label: "Channels", filter: "channel" },
            { type: "referrers", label: "Referrers", filter: "referrer" },
            {
              type: "referrerUrls",
              label: "Referrer URLs",
              filter: "referrerUrl",
            },
          ]}
        />
        <BreakdownCard
          tabs={[
            { type: "utmSource", label: "UTM source", filter: "utmSource" },
            { type: "utmMedium", label: "Medium", filter: "utmMedium" },
            { type: "utmCampaign", label: "Campaign", filter: "utmCampaign" },
            { type: "utmTerm", label: "Term", filter: "utmTerm" },
            { type: "utmContent", label: "Content", filter: "utmContent" },
          ]}
        />
        <BreakdownCard
          tabs={[
            { type: "countries", label: "Countries", filter: "country" },
            { type: "regions", label: "Regions", filter: "region" },
            { type: "cities", label: "Cities", filter: "city" },
            { type: "languages", label: "Languages", filter: "language" },
          ]}
        />
        <BreakdownCard
          tabs={[
            { type: "browsers", label: "Browsers", filter: "browser" },
            {
              type: "browserVersions",
              label: "Browser versions",
              filter: "browserVersion",
            },
          ]}
        />
        <BreakdownCard
          tabs={[
            { type: "os", label: "OS", filter: "os" },
            { type: "osVersions", label: "OS versions", filter: "osVersion" },
            { type: "devices", label: "Devices", filter: "device" },
            { type: "screens", label: "Screens", filter: "screen" },
          ]}
        />
        <BreakdownCard
          tabs={[
            { type: "outbound", label: "Outbound links", filter: "prop:url" },
            { type: "downloads", label: "Downloads", filter: "prop:url" },
            ...(shared
              ? []
              : ([
                  { type: "notFound", label: "404 pages", filter: "path" },
                  { type: "forms", label: "Forms", filter: "prop:form" },
                ] as const)),
          ]}
        />
        <BreakdownCard
          tabs={[{ type: "events", label: "Custom events", filter: "event" }]}
        />
      </div>
    </div>
  );
}
