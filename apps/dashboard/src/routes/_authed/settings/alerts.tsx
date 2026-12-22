import {
  ALERT_WINDOWS,
  describeMetricAlert,
  isMetricAlertConfig,
  type FilterField,
} from "@beacon/shared";
import {
  Delete02Icon,
  PencilEdit02Icon,
  PlusSignIcon,
  SentIcon,
} from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { PageHeader } from "@/components/layout/page-header";
import { QueryError } from "@/components/query-error";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { AlertDialog } from "@/features/alerts/alert-dialog";
import { describeFilter } from "@/features/analytics/filter-labels";
import { errorMessage } from "@/lib/errors";
import { orpc } from "@/lib/orpc-client";

export const Route = createFileRoute("/_authed/settings/alerts")({
  head: () => ({ meta: [{ title: "Alerts · Beacon" }] }),
  component: AlertsPage,
});

const TYPE_LABELS = {
  digest: "Digest",
  spike: "Traffic spike",
  zero_traffic: "No traffic",
  vitals_regression: "Web Vitals regression",
  metric: "Metric",
} as const;

function AlertsPage() {
  const queryClient = useQueryClient();
  const rules = useQuery(orpc.alerts.list.queryOptions());
  const channels = useQuery(orpc.alerts.channels.queryOptions());
  const remove = useMutation(
    orpc.alerts.delete.mutationOptions({
      onSuccess: () =>
        queryClient.invalidateQueries({ queryKey: orpc.alerts.key() }),
      onError: (e) => toast.error(errorMessage(e)),
    }),
  );
  const test = useMutation(
    orpc.alerts.testDelivery.mutationOptions({
      onSuccess: () =>
        toast.success("Test queued. Check the destination in a few seconds."),
      onError: (e) => toast.error(errorMessage(e)),
    }),
  );

  return (
    <>
      <PageHeader
        title="Alerts & digests"
        description="Email or webhook (Discord, Slack, Telegram) summaries, and alerts on spikes, downtime, slower deploys or any metric."
        actions={
          <AlertDialog
            trigger={
              <Button>
                <HugeiconsIcon
                  strokeWidth={2}
                  icon={PlusSignIcon}
                  className="size-4"
                />{" "}
                New alert
              </Button>
            }
          />
        }
      />
      <Card>
        <CardContent>
          {!rules.data ? (
            rules.isError ? (
              <QueryError error={rules.error} />
            ) : (
              <Skeleton className="h-32" />
            )
          ) : rules.data.length === 0 ? (
            <p className="text-muted-foreground py-10 text-center text-sm">
              No alerts yet.
            </p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Website</TableHead>
                  <TableHead>Type</TableHead>
                  <TableHead>Destination</TableHead>
                  <TableHead className="hidden xl:table-cell">
                    Last sent
                  </TableHead>
                  <TableHead />
                </TableRow>
              </TableHeader>
              <TableBody>
                {rules.data.map((r) => (
                  <TableRow key={r.id}>
                    <TableCell>{r.website.name}</TableCell>
                    <TableCell>
                      <div className="flex items-center gap-2">
                        {TYPE_LABELS[r.type]}
                        {r.config.frequency && (
                          <Badge variant="secondary">
                            {r.config.frequency}
                          </Badge>
                        )}
                        {!r.isActive && (
                          <Badge variant="secondary">Paused</Badge>
                        )}
                        {r.channel === "email" &&
                          channels.data?.email === false && (
                            <Badge
                              tone="destructive"
                              title="Set up SMTP under Settings"
                            >
                              Email off
                            </Badge>
                          )}
                      </div>
                      {isMetricAlertConfig(r.config) && (
                        <div className="text-muted-foreground line-clamp-2 w-64 text-xs whitespace-normal">
                          {describeMetricAlert(r.config, r.goal?.name)},{" "}
                          {ALERT_WINDOWS[r.config.windowHours]}
                          {Object.entries(r.config.filters ?? {}).map(
                            ([field, filter]) =>
                              filter &&
                              ` · ${describeFilter(field as FilterField, filter)}`,
                          )}
                        </div>
                      )}
                    </TableCell>
                    <TableCell className="max-w-56 truncate font-mono text-xs">
                      {r.config.target}
                    </TableCell>
                    <TableCell className="hidden xl:table-cell">
                      {r.lastTriggeredAt
                        ? new Date(r.lastTriggeredAt).toLocaleString()
                        : "Never"}
                    </TableCell>
                    <TableCell>
                      <div className="flex justify-end gap-1">
                        <Button
                          variant="ghost"
                          size="icon"
                          aria-label="Send test"
                          title="Send test"
                          disabled={
                            test.isPending && test.variables.id === r.id
                          }
                          onClick={() => test.mutate({ id: r.id })}
                        >
                          <HugeiconsIcon
                            strokeWidth={2}
                            icon={SentIcon}
                            className="size-4"
                          />
                        </Button>
                        <AlertDialog
                          rule={r}
                          trigger={
                            <Button
                              variant="ghost"
                              size="icon"
                              aria-label="Edit"
                              title="Edit"
                            >
                              <HugeiconsIcon
                                strokeWidth={2}
                                icon={PencilEdit02Icon}
                                className="size-4"
                              />
                            </Button>
                          }
                        />
                        <ConfirmDialog
                          trigger={
                            <Button
                              variant="ghost"
                              size="icon"
                              aria-label="Delete"
                              title="Delete"
                            >
                              <HugeiconsIcon
                                strokeWidth={2}
                                icon={Delete02Icon}
                                className="size-4"
                              />
                            </Button>
                          }
                          title="Delete this alert?"
                          description={`${TYPE_LABELS[r.type]} for ${r.website.name} to ${r.config.target} stops immediately.`}
                          action="Delete alert"
                          onConfirm={() => remove.mutateAsync({ id: r.id })}
                        />
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </>
  );
}
