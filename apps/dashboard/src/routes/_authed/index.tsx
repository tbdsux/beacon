import { GlobalIcon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { useQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { PageHeader } from "@/components/layout/page-header";
import { QueryError } from "@/components/query-error";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { CreateWebsiteDialog } from "@/features/websites/create-website-dialog";
import { WebsiteSparkline } from "@/features/websites/website-sparkline";
import { formatNumber } from "@/lib/format";
import { orpc } from "@/lib/orpc-client";

export const Route = createFileRoute("/_authed/")({
  head: () => ({ meta: [{ title: "Websites · Beacon" }] }),
  component: WebsitesPage,
});

function WebsitesPage() {
  const { user } = Route.useRouteContext();
  const { data, isPending, error } = useQuery(
    orpc.websites.list.queryOptions(),
  );
  const canCreate = user.role !== "viewer";

  return (
    <>
      <PageHeader
        title="Websites"
        description="Visitors and pageviews over the last 24 hours."
        actions={canCreate && <CreateWebsiteDialog />}
      />
      {isPending && <Skeleton className="h-32" />}
      {error && !data && <QueryError error={error} />}
      {data?.length === 0 && (
        <Card>
          <CardContent className="text-muted-foreground flex flex-col items-center gap-2 py-10 text-center text-sm">
            <HugeiconsIcon
              strokeWidth={2}
              icon={GlobalIcon}
              className="size-6"
            />
            No websites yet.
            {canCreate && " Add one to get your tracking snippet."}
          </CardContent>
        </Card>
      )}
      <div className="grid gap-6 sm:grid-cols-2 xl:grid-cols-3">
        {data?.map((site) => (
          <Link
            key={site.id}
            to="/websites/$websiteId"
            params={{ websiteId: site.id }}
            search={{}}
          >
            <Card className="hover:border-brand/60 transition-colors">
              <CardContent className="grid gap-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="truncate font-semibold">{site.name}</div>
                    <div className="text-muted-foreground truncate font-mono text-xs">
                      {site.domain}
                    </div>
                  </div>
                  {!site.isActive && <Badge variant="secondary">Paused</Badge>}
                </div>
                <div className="flex gap-6 text-sm">
                  <div>
                    <div className="tabular text-2xl font-semibold tracking-tight">
                      {formatNumber(site.visitors24h)}
                    </div>
                    <div className="text-muted-foreground text-xs">
                      visitors
                    </div>
                  </div>
                  <div>
                    <div className="tabular text-2xl font-semibold tracking-tight">
                      {formatNumber(site.pageviews24h)}
                    </div>
                    <div className="text-muted-foreground text-xs">
                      pageviews
                    </div>
                  </div>
                </div>
                <WebsiteSparkline websiteId={site.id} />
              </CardContent>
            </Card>
          </Link>
        ))}
      </div>
    </>
  );
}
