import { Card } from "@/components/ui/card";
import { BreakdownCard } from "./breakdown-card";
import { KpiCards } from "./kpi-cards";
import { TimeseriesChart } from "./timeseries-chart";

export function OverviewPanel({ canManage }: { canManage: boolean }) {
  return (
    // Container queries: column counts follow the space left beside the sidebar, not the viewport.
    <div className="@container grid gap-6">
      <Card className="gap-0 overflow-hidden py-0">
        <KpiCards />
        <TimeseriesChart canManage={canManage} />
      </Card>
      <div className="grid gap-6 @4xl:grid-cols-2 @[110rem]:grid-cols-3">
        <BreakdownCard
          tabs={[
            { type: "pages", label: "Pages", filter: "path" },
            { type: "entry", label: "Entry", filter: "path" },
            { type: "exit", label: "Exit", filter: "path" },
          ]}
        />
        <BreakdownCard
          tabs={[
            { type: "referrers", label: "Referrers", filter: "referrer" },
            { type: "utmSource", label: "UTM source", filter: "utmSource" },
            { type: "utmMedium", label: "Medium", filter: "utmMedium" },
            { type: "utmCampaign", label: "Campaign", filter: "utmCampaign" },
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
            { type: "os", label: "OS", filter: "os" },
            { type: "devices", label: "Devices", filter: "device" },
          ]}
        />
        <BreakdownCard
          tabs={[
            { type: "outbound", label: "Outbound links", filter: "prop:url" },
            { type: "downloads", label: "Downloads", filter: "prop:url" },
          ]}
        />
        <BreakdownCard
          tabs={[{ type: "events", label: "Custom events", filter: "event" }]}
        />
      </div>
    </div>
  );
}
