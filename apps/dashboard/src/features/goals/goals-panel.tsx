import {
  Analytics01Icon,
  Delete02Icon,
  PencilEdit02Icon,
  PlusSignIcon,
} from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { QueryError } from "@/components/query-error";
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
import { DeltaBadge } from "@/features/analytics/delta-badge";
import { useAnalyticsFilters } from "@/features/analytics/hooks/use-analytics-filters";
import { errorMessage } from "@/lib/errors";
import { formatMoney, formatNumber, formatPercent } from "@/lib/format";
import { orpc, type client } from "@/lib/orpc-client";
import { GoalDialog, type Goal } from "./goal-dialog";

type Stats = Awaited<ReturnType<typeof client.goals.stats>>[number];

export function GoalsPanel({ canManage }: { canManage: boolean }) {
  const { websiteId, queryInput, previousRange, search } =
    useAnalyticsFilters();
  const goals = useQuery(
    orpc.goals.list.queryOptions({ input: { websiteId } }),
  );
  const hasGoals = (goals.data?.length ?? 0) > 0;
  const stats = useQuery({
    ...orpc.goals.stats.queryOptions({ input: queryInput }),
    enabled: hasGoals,
  });
  const previous = useQuery({
    ...orpc.goals.stats.queryOptions({
      input: { ...queryInput, ...previousRange },
    }),
    enabled: hasGoals && search.compare,
  });
  const error = goals.error ?? stats.error ?? previous.error;

  return (
    <div className="grid gap-6">
      {canManage && (
        <GoalDialog
          websiteId={websiteId}
          trigger={
            <Button className="w-fit">
              <HugeiconsIcon
                strokeWidth={2}
                icon={PlusSignIcon}
                className="size-4"
              />{" "}
              New goal
            </Button>
          }
        />
      )}
      {error && <QueryError error={error} />}
      {goals.isPending && <Skeleton className="h-40" />}
      {goals.data?.length === 0 && (
        <Card>
          <CardContent className="text-muted-foreground py-10 text-center text-sm">
            Goals count the visitors who send an event or reach a page, and the
            share of all visitors they make up.
          </CardContent>
        </Card>
      )}
      {goals.data && hasGoals && (
        <Card>
          <CardContent>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Goal</TableHead>
                  <TableHead className="text-right">Conversions</TableHead>
                  <TableHead className="text-right">Completions</TableHead>
                  <TableHead className="text-right">Conversion rate</TableHead>
                  <TableHead className="text-right">Revenue</TableHead>
                  <TableHead />
                </TableRow>
              </TableHeader>
              <TableBody>
                {goals.data.map((goal) => (
                  <GoalRow
                    key={goal.id}
                    goal={goal}
                    canManage={canManage}
                    stats={stats.data?.find((s) => s.goalId === goal.id)}
                    previous={
                      search.compare
                        ? previous.data?.find((s) => s.goalId === goal.id)
                        : undefined
                    }
                  />
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      )}
    </div>
  );
}

const COLUMNS = [
  ["conversions", formatNumber],
  ["completions", formatNumber],
  ["conversionRate", formatPercent],
] as const;

function GoalRow({
  goal,
  canManage,
  stats,
  previous,
}: {
  goal: Goal;
  canManage: boolean;
  stats: Stats | undefined;
  previous: Stats | undefined;
}) {
  return (
    <TableRow>
      <TableCell>
        <div className="font-medium">{goal.name}</div>
        <div className="text-muted-foreground max-w-60 truncate font-mono text-xs">
          {goal.type === "event" ? `event: ${goal.value}` : goal.value}
        </div>
      </TableCell>
      {COLUMNS.map(([key, format]) => (
        <TableCell key={key} className="tabular text-right">
          {stats ? (
            <Compared
              current={stats[key]}
              previous={previous?.[key]}
              format={(n) => format(n)}
            />
          ) : (
            <Skeleton className="ml-auto h-4 w-12" />
          )}
        </TableCell>
      ))}
      <TableCell className="tabular text-right">
        {stats?.revenue.map((r) => (
          <div key={r.currency}>
            <Compared
              current={r.revenue}
              previous={
                previous?.revenue.find((p) => p.currency === r.currency)
                  ?.revenue
              }
              format={(n) => formatMoney(n, r.currency)}
            />
          </div>
        ))}
        {stats?.revenue.length === 0 && (
          <span className="text-muted-foreground">–</span>
        )}
      </TableCell>
      <TableCell>
        <GoalActions goal={goal} canManage={canManage} />
      </TableCell>
    </TableRow>
  );
}

function Compared({
  current,
  previous,
  format,
}: {
  current: number;
  previous: number | undefined;
  format: (n: number) => string;
}) {
  return (
    <span className="inline-flex flex-col items-end gap-0.5">
      {format(current)}
      {previous !== undefined && (
        <DeltaBadge current={current} previous={previous} format={format} />
      )}
    </span>
  );
}

function GoalActions({ goal, canManage }: { goal: Goal; canManage: boolean }) {
  const { websiteId } = useAnalyticsFilters();
  const queryClient = useQueryClient();
  const remove = useMutation(
    orpc.goals.delete.mutationOptions({
      onSuccess: () =>
        Promise.all(
          [
            orpc.goals.key(),
            orpc.analytics.metrics.key(),
            orpc.alerts.key(),
          ].map((queryKey) => queryClient.invalidateQueries({ queryKey })),
        ),
      onError: (e) => toast.error(errorMessage(e)),
    }),
  );

  return (
    <div className="flex justify-end gap-1">
      <Button
        variant="ghost"
        size="icon"
        aria-label={`Show ${goal.name} in breakdowns`}
        title="Show in breakdowns"
        render={
          <Link
            from="/websites/$websiteId"
            to="."
            search={(prev) => ({ ...prev, tab: "overview", goal: goal.id })}
          />
        }
        nativeButton={false}
      >
        <HugeiconsIcon
          strokeWidth={2}
          icon={Analytics01Icon}
          className="size-4"
        />
      </Button>
      {canManage && (
        <>
          <GoalDialog
            websiteId={websiteId}
            goal={goal}
            trigger={
              <Button
                variant="ghost"
                size="icon"
                aria-label={`Edit ${goal.name}`}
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
                aria-label={`Delete ${goal.name}`}
                title="Delete"
              >
                <HugeiconsIcon
                  strokeWidth={2}
                  icon={Delete02Icon}
                  className="size-4"
                />
              </Button>
            }
            title={`Delete "${goal.name}"?`}
            description="Alerts on this goal are deleted with it. Your analytics data is not affected."
            action="Delete goal"
            onConfirm={() => remove.mutateAsync({ id: goal.id, websiteId })}
          />
        </>
      )}
    </div>
  );
}
