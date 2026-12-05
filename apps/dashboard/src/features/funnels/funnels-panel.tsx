import type { FunnelStep } from "@beacon/shared";
import {
  Delete02Icon,
  PencilEdit02Icon,
  PlusSignIcon,
} from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { QueryError } from "@/components/query-error";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { useAnalyticsFilters } from "@/features/analytics/hooks/use-analytics-filters";
import { errorMessage } from "@/lib/errors";
import { formatNumber, formatPercent } from "@/lib/format";
import { orpc } from "@/lib/orpc-client";
import { FunnelDialog } from "./funnel-dialog";

interface Funnel {
  id: string;
  name: string;
  steps: FunnelStep[];
  windowSeconds: number;
}

export function FunnelsPanel({ canManage }: { canManage: boolean }) {
  const { websiteId } = useAnalyticsFilters();
  const funnels = useQuery(
    orpc.funnels.list.queryOptions({ input: { websiteId } }),
  );

  return (
    <div className="grid gap-6">
      {canManage && (
        <FunnelDialog
          websiteId={websiteId}
          trigger={
            <Button className="w-fit">
              <HugeiconsIcon
                strokeWidth={2}
                icon={PlusSignIcon}
                className="size-4"
              />{" "}
              New funnel
            </Button>
          }
        />
      )}
      {funnels.isPending && <Skeleton className="h-40" />}
      {funnels.isError && <QueryError error={funnels.error} />}
      {funnels.data?.length === 0 && (
        <Card>
          <CardContent className="text-muted-foreground py-10 text-center text-sm">
            Funnels show how many visitors complete a sequence of pages or
            events.
          </CardContent>
        </Card>
      )}
      {funnels.data?.map((f) => (
        <FunnelCard key={f.id} funnel={f} canManage={canManage} />
      ))}
    </div>
  );
}

function FunnelCard({
  funnel,
  canManage,
}: {
  funnel: Funnel;
  canManage: boolean;
}) {
  const { queryInput, websiteId } = useAnalyticsFilters();
  const queryClient = useQueryClient();
  const result = useQuery(
    orpc.funnels.evaluate.queryOptions({
      input: { ...queryInput, funnelId: funnel.id },
    }),
  );
  const remove = useMutation(
    orpc.funnels.delete.mutationOptions({
      onSuccess: () =>
        queryClient.invalidateQueries({ queryKey: orpc.funnels.key() }),
      onError: (e) => toast.error(errorMessage(e)),
    }),
  );
  const first = Math.max(1, result.data?.[0]?.visitors ?? 0);

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between">
        <CardTitle>{funnel.name}</CardTitle>
        {canManage && (
          <div className="flex gap-1">
            <FunnelDialog
              websiteId={websiteId}
              funnel={funnel}
              trigger={
                <Button variant="ghost" size="icon" aria-label="Edit funnel">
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
                <Button variant="ghost" size="icon" aria-label="Delete funnel">
                  <HugeiconsIcon
                    strokeWidth={2}
                    icon={Delete02Icon}
                    className="size-4"
                  />
                </Button>
              }
              title={`Delete "${funnel.name}"?`}
              description="The funnel definition is removed. Your analytics data is not affected."
              action="Delete funnel"
              onConfirm={() => remove.mutateAsync({ id: funnel.id, websiteId })}
            />
          </div>
        )}
      </CardHeader>
      <CardContent className="grid gap-2">
        {result.isError && <QueryError error={result.error} />}
        {funnel.steps.map((step, i) => {
          const visitors = result.data?.[i]?.visitors ?? 0;
          const previous =
            i === 0 ? visitors : (result.data?.[i - 1]?.visitors ?? 0);

          return (
            <div key={i} className="grid gap-1">
              <div className="flex justify-between gap-2 text-sm">
                <span className="truncate">
                  <span className="text-muted-foreground">{i + 1}.</span>{" "}
                  <span className="font-mono text-xs">
                    {step.type === "event"
                      ? `event: ${step.value}`
                      : step.value}
                  </span>
                </span>
                {result.data ? (
                  <span className="tabular shrink-0">
                    {formatNumber(visitors)} · {formatPercent(visitors / first)}
                    {i > 0 && previous > 0 && (
                      <span className="text-muted-foreground">
                        {" "}
                        ({formatPercent(1 - visitors / previous)} drop)
                      </span>
                    )}
                  </span>
                ) : (
                  result.isPending && <Skeleton className="h-4 w-24 shrink-0" />
                )}
              </div>
              <div className="bg-muted h-2 overflow-hidden rounded-full">
                <div
                  className="bg-brand h-full rounded-full"
                  style={{ width: `${(visitors / first) * 100}%` }}
                />
              </div>
            </div>
          );
        })}
      </CardContent>
    </Card>
  );
}
