import {
  Bug01Icon,
  Coins01Icon,
  CursorPointer01Icon,
  DashboardSpeed01Icon,
  DashboardSquare01Icon,
  FilterIcon,
  LiveStreaming02Icon,
  RepeatIcon,
  Route01Icon,
  Search01Icon,
  Settings02Icon,
  Target02Icon,
} from "@hugeicons/core-free-icons";
import { HugeiconsIcon, type IconSvgElement } from "@hugeicons/react";
import { useQuery } from "@tanstack/react-query";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, type ReactNode } from "react";
import { toast } from "sonner";
import { z } from "zod";
import { PageHeader } from "@/components/layout/page-header";
import { QueryError } from "@/components/query-error";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { AnalyticsFilterProvider } from "@/features/analytics/analytics-filter-context";
import { DeployImpact } from "@/features/analytics/deploy-impact";
import { ErrorsPanel } from "@/features/analytics/errors-panel";
import { EventsPanel } from "@/features/analytics/events-panel";
import { LivePanel } from "@/features/analytics/live-panel";
import { OverviewPanel } from "@/features/analytics/overview-panel";
import { analyticsSearchSchema } from "@/features/analytics/search-schema";
import { AnalyticsToolbar } from "@/features/analytics/toolbar";
import { VitalCauses } from "@/features/analytics/vital-causes";
import { WebVitalsPanel } from "@/features/analytics/web-vitals-panel";
import { ExportDialog } from "@/features/exports/export-dialog";
import { FunnelsPanel } from "@/features/funnels/funnels-panel";
import { GoalsPanel } from "@/features/goals/goals-panel";
import { ImportsCard } from "@/features/imports/imports-card";
import { JourneysPanel } from "@/features/journeys/journeys-panel";
import { RetentionPanel } from "@/features/retention/retention-panel";
import { RevenuePanel } from "@/features/revenue/revenue-panel";
import { SearchConsoleCard } from "@/features/search-console/search-console-card";
import { SearchPanel } from "@/features/search-console/search-panel";
import { SharingCard } from "@/features/sharing/sharing-card";
import { SnippetPanel } from "@/features/websites/snippet-panel";
import { WebsiteSettingsPanel } from "@/features/websites/website-settings-panel";
import { formatNumber } from "@/lib/format";
import { orpc } from "@/lib/orpc-client";
import { pagePathSchema, RETENTION_PERIODS } from "@/lib/schemas/analytics";

const TABS = [
  "overview",
  "events",
  "goals",
  "revenue",
  "funnels",
  "live",
  "vitals",
  "errors",
  "search",
  "journeys",
  "retention",
  "settings",
] as const;

const TAB_META: Record<(typeof TABS)[number], [string, IconSvgElement]> = {
  overview: ["Overview", DashboardSquare01Icon],
  events: ["Events", CursorPointer01Icon],
  goals: ["Goals", Target02Icon],
  revenue: ["Revenue", Coins01Icon],
  funnels: ["Funnels", FilterIcon],
  live: ["Live", LiveStreaming02Icon],
  vitals: ["Web Vitals", DashboardSpeed01Icon],
  errors: ["Errors", Bug01Icon],
  search: ["Search", Search01Icon],
  journeys: ["Journeys", Route01Icon],
  retention: ["Retention", RepeatIcon],
  settings: ["Settings", Settings02Icon],
};

/** How /api/google/callback says what came of a sign-in at Google. */
const GOOGLE_RESULTS = ["connected", "denied", "failed"] as const;

const searchSchema = analyticsSearchSchema.extend({
  tab: z.enum(TABS).catch("overview").default("overview"),
  /** The deploy compared on the Web Vitals tab; `vitals_regression` alerts link to it. */
  deploy: z.uuid().optional().catch(undefined),
  google: z.enum(GOOGLE_RESULTS).optional().catch(undefined),
  /** The Journeys tab's page. */
  page: pagePathSchema.optional().catch(undefined),
  /** The Retention tab's cohort length. */
  cohort: z.enum(RETENTION_PERIODS).optional().catch(undefined),
});

export const Route = createFileRoute("/_authed/websites/$websiteId")({
  validateSearch: searchSchema,
  component: WebsitePage,
});

function WebsitePage() {
  const { websiteId } = Route.useParams();
  const search = Route.useSearch();
  const navigate = useNavigate({ from: Route.fullPath });
  const website = useQuery(
    orpc.websites.get.queryOptions({ input: { websiteId } }),
  );

  const googleResult = search.google;

  useEffect(() => {
    if (!googleResult) {
      return;
    }

    if (googleResult === "connected") {
      toast.success("Connected to Google", { id: "google" });
    } else {
      toast.error(
        googleResult === "denied"
          ? "Google was not connected: access was not granted."
          : "Google could not be connected. Try again, and tick the box for read-only access on Google's page.",
        { id: "google" },
      );
    }

    void navigate({
      search: (prev) => ({ ...prev, google: undefined }),
      replace: true,
    });
  }, [googleResult, navigate]);

  if (!website.data) {
    return website.isError ? (
      <QueryError error={website.error} />
    ) : (
      <Skeleton className="h-96" />
    );
  }

  const site = website.data;

  return (
    <AnalyticsFilterProvider
      websiteId={websiteId}
      timeZone={site.timezone}
      search={search}
    >
      <PageHeader
        title={site.name}
        description={
          <span className="flex flex-wrap items-center gap-3">
            <span className="font-mono">{site.domain}</span>
            <OnlineNow websiteId={websiteId} />
          </span>
        }
        actions={<ExportDialog />}
      />
      <Tabs
        className="@container"
        value={search.tab}
        onValueChange={(tab) =>
          void navigate({
            search: (prev) => ({ ...prev, tab: tab as (typeof TABS)[number] }),
          })
        }
      >
        <div className="overflow-x-auto border-b">
          <TabsList variant="line" className="h-11 gap-2 p-0">
            {TABS.map((t) => {
              const [label, Icon] = TAB_META[t];

              return (
                <TabsTrigger
                  key={t}
                  value={t}
                  className="flex-none px-3 group-data-[orientation=horizontal]/tabs:after:bottom-0"
                >
                  <HugeiconsIcon strokeWidth={2} icon={Icon} />
                  {label}
                </TabsTrigger>
              );
            })}
          </TabsList>
        </div>
        {search.tab !== "live" && search.tab !== "settings" && (
          <div className="bg-background/80 sticky top-0 z-20 -mx-4 px-4 py-3 backdrop-blur md:-mx-8 md:px-8">
            <AnalyticsToolbar canManage={site.canManage} />
          </div>
        )}
        <TabsContent value="overview">
          <OverviewPanel canManage={site.canManage} />
        </TabsContent>
        <TabsContent value="events">
          <EventsPanel />
        </TabsContent>
        <TabsContent value="goals">
          <GoalsPanel canManage={site.canManage} />
        </TabsContent>
        <TabsContent value="revenue">
          <RevenuePanel />
        </TabsContent>
        <TabsContent value="funnels">
          <FunnelsPanel canManage={site.canManage} />
        </TabsContent>
        <TabsContent value="live" className="mt-3">
          <LivePanel websiteId={websiteId} />
        </TabsContent>
        <TabsContent value="vitals">
          {/* Keyed so one site's numbers never show while another's load. */}
          <WebVitalsPanel key={websiteId} enabled={site.trackWebVitals}>
            <DeployImpact
              deployId={search.deploy}
              onSelect={(deploy) =>
                void navigate({
                  search: (prev) => ({ ...prev, deploy }),
                  replace: true,
                })
              }
            />
            <VitalCauses />
          </WebVitalsPanel>
        </TabsContent>
        <TabsContent value="errors">
          <ErrorsPanel enabled={site.trackErrors} />
        </TabsContent>
        <TabsContent value="search">
          <SearchPanel canManage={site.canManage} />
        </TabsContent>
        <TabsContent value="journeys">
          <JourneysPanel page={search.page} />
        </TabsContent>
        <TabsContent value="retention">
          <RetentionPanel period={search.cohort} />
        </TabsContent>
        <TabsContent value="settings" className="mt-3">
          {site.canManage ? (
            <div className="grid items-start gap-6 @5xl:grid-cols-2">
              <SettingsSection title="Install & share">
                <SnippetPanel website={site} />
                {/* Keyed so switching sites never submits one site's form state to another. */}
                <SharingCard key={site.id} website={site} />
                {/* Nested to sit in the shorter column. */}
                <SettingsSection title="Data from other tools">
                  <ImportsCard key={site.id} websiteId={site.id} />
                  <SearchConsoleCard
                    key={`search-${site.id}`}
                    websiteId={site.id}
                  />
                </SettingsSection>
              </SettingsSection>
              <SettingsSection title="Configuration">
                <WebsiteSettingsPanel key={site.id} website={site} />
              </SettingsSection>
            </div>
          ) : (
            <SnippetPanel website={site} />
          )}
        </TabsContent>
      </Tabs>
    </AnalyticsFilterProvider>
  );
}

function SettingsSection({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <section className="grid grid-cols-1 gap-6">
      <h2 className="text-muted-foreground -mb-3 text-xs font-medium tracking-wide uppercase">
        {title}
      </h2>
      {children}
    </section>
  );
}

function OnlineNow({ websiteId }: { websiteId: string }) {
  const { data } = useQuery({
    ...orpc.analytics.realtime.queryOptions({ input: { websiteId } }),
    refetchInterval: 10_000,
  });

  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-brand/30 bg-brand/10 px-2.5 py-0.5 text-xs font-medium text-brand">
      <span className="relative flex size-1.5" aria-hidden>
        <span className="absolute inline-flex size-full animate-ping rounded-full bg-brand opacity-75" />
        <span className="relative inline-flex size-1.5 rounded-full bg-brand" />
      </span>
      <span className="tabular">{formatNumber(data?.visitors ?? 0)}</span>{" "}
      online now
    </span>
  );
}
