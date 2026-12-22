import type { VitalChange, VitalVerdict } from "@beacon/db-clickhouse";
import { DEPLOY_CATEGORY } from "@beacon/shared";
import {
  ArrowDownRight01Icon,
  ArrowUpRight01Icon,
  MinusSignIcon,
} from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { QueryError } from "@/components/query-error";
import {
  Card,
  CardAction,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useNow } from "@/hooks/use-now";
import { formatNumber } from "@/lib/format";
import { orpc } from "@/lib/orpc-client";
import { cn } from "@/lib/utils";
import { formatChange, formatSpan, headline } from "./deploy-verdict";
import { useAnalyticsFilters } from "./hooks/use-analytics-filters";
import { formatVital, METRICS, type Metric } from "./web-vitals-panel";

interface Deploy {
  id: string;
  title: string;
  occurredAt: Date;
}

const ORDER = Object.keys(METRICS);

const TEXT: Record<VitalVerdict, string> = {
  worse: "text-destructive",
  better: "text-brand",
  same: "text-muted-foreground",
  insufficient: "text-muted-foreground",
};

const FILL: Record<VitalVerdict, string> = {
  worse: "bg-destructive",
  better: "bg-brand",
  same: "bg-muted-foreground/70",
  insufficient: "bg-muted-foreground/40",
};

/**
 * Web Vitals before and after a deploy. `deployId` is the one picked in the URL, which may be
 * outside the selected range; without it the newest deploy in the range is shown.
 */
export function DeployImpact({
  deployId,
  onSelect,
}: {
  deployId: string | undefined;
  onSelect: (deployId: string) => void;
}) {
  const { queryInput, timeZone } = useAnalyticsFilters();
  const now = useNow();
  const { websiteId, from, to, filters } = queryInput;
  const annotations = useQuery(
    orpc.annotations.list.queryOptions({ input: { websiteId, from, to } }),
  );
  // Planned deploys have nothing to compare yet.
  const deploys: Deploy[] = (annotations.data ?? []).filter(
    (a) => a.category === DEPLOY_CATEGORY && a.occurredAt.getTime() <= now,
  );
  const selected = deployId ?? deploys[0]?.id;
  const impact = useQuery({
    ...orpc.analytics.deployImpact.queryOptions({
      input: { websiteId, annotationId: selected ?? "", filters },
    }),
    enabled: selected !== undefined,
    placeholderData: keepPreviousData,
  });
  const picked = impact.data?.deploy;
  const options =
    picked && !deploys.some((d) => d.id === picked.id)
      ? [...deploys, picked]
      : deploys;
  const when = (date: Date) =>
    date.toLocaleString("en", {
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
      timeZone,
    });

  return (
    <Card>
      <CardHeader>
        <CardTitle>Before and after a deploy</CardTitle>
        {options.length > 0 && (
          <CardAction>
            <Select
              // Deleted, or outside the range and still loading: there is no title to show.
              value={options.find((d) => d.id === selected)?.id ?? null}
              items={options.map((d) => ({ value: d.id, label: d.title }))}
              onValueChange={(id) => id && onSelect(id)}
            >
              <SelectTrigger
                size="sm"
                aria-label="Deploy"
                className="max-w-48 @2xl/card-header:max-w-80"
              >
                <SelectValue placeholder="Choose a deploy" />
              </SelectTrigger>
              <SelectContent
                align="end"
                alignItemWithTrigger={false}
                className="max-h-80 w-auto max-w-96"
              >
                {options.map((d) => (
                  <SelectItem key={d.id} value={d.id}>
                    <span className="max-w-64 truncate">{d.title}</span>
                    <span className="text-muted-foreground tabular ml-auto">
                      {when(d.occurredAt)}
                    </span>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </CardAction>
        )}
      </CardHeader>
      <CardContent>
        {selected === undefined ? (
          annotations.isPending ? (
            <Skeleton className="h-56" />
          ) : annotations.error ? (
            <QueryError error={annotations.error} />
          ) : (
            <p className="text-muted-foreground py-10 text-center text-sm">
              No deploys in this period. Mark each release with the Beacon
              deploy GitHub Action, the HTTP API, or an annotation with the
              category <code className="font-mono">{DEPLOY_CATEGORY}</code> on
              the Overview tab.
            </p>
          )
        ) : impact.data ? (
          <Comparison
            impact={impact.data}
            when={when(impact.data.deploy.occurredAt)}
            stale={impact.isPlaceholderData}
          />
        ) : impact.error ? (
          <QueryError error={impact.error} />
        ) : (
          <Skeleton className="h-56" />
        )}
      </CardContent>
    </Card>
  );
}

function Comparison({
  impact,
  when,
  stale,
}: {
  impact: {
    deploy: Deploy & { description: string | null };
    from: Date;
    to: Date;
    complete: boolean;
    summary: VitalChange[];
    routes: (VitalChange & { path: string })[];
  };
  when: string;
  stale: boolean;
}) {
  const { deploy, from, to, complete, routes } = impact;
  const { text, verdict } = headline(deploy.title, impact.summary, routes);
  const span = formatSpan((to.getTime() - from.getTime()) / 2);
  const summary = impact.summary.toSorted(
    (a, b) => ORDER.indexOf(a.metric) - ORDER.indexOf(b.metric),
  );
  // The first line of a commit message is its subject.
  const subject = deploy.description?.split("\n", 1)[0];

  return (
    <div className={cn("grid gap-6", stale && "opacity-60")}>
      <div className="grid gap-1.5">
        <p
          className={cn(
            "text-xl font-semibold tracking-tight wrap-anywhere text-balance @3xl:text-2xl",
            (verdict === "worse" || verdict === "better") && TEXT[verdict],
          )}
        >
          {text}
        </p>
        {subject && subject !== deploy.title && (
          <p className="wrap-anywhere">{subject}</p>
        )}
        <p className="text-muted-foreground">
          {when} · {span} before the deploy compared with {span} after it
          {!complete && ", so far"}
        </p>
      </div>
      {summary.length > 0 && (
        <div className="bg-border grid gap-px overflow-hidden rounded-lg ring-1 ring-foreground/10 @xl:grid-cols-2 @5xl:grid-cols-4">
          {summary.map((change) => (
            <MetricChange key={change.metric} change={change} />
          ))}
        </div>
      )}
      {routes.length > 0 && <RouteChanges routes={routes} />}
    </div>
  );
}

function MetricChange({ change }: { change: VitalChange }) {
  const { metric, before, after, verdict } = change;
  const max = Math.max(before ?? 0, after ?? 0) || 1;

  return (
    <div className="bg-card grid content-start gap-3 p-4">
      <div className="flex items-baseline justify-between gap-2">
        <span
          className="font-medium"
          title={METRICS[metric as Metric]?.label ?? metric}
        >
          {metric} <span className="text-muted-foreground">p75</span>
        </span>
        <Change change={change} />
      </div>
      <dl className="grid gap-2">
        {(
          [
            ["Before", before, change.beforeSamples, "bg-muted-foreground/40"],
            ["After", after, change.afterSamples, FILL[verdict]],
          ] as const
        ).map(([label, value, samples, fill]) => (
          <div key={label} className="grid gap-1">
            <div className="flex items-baseline justify-between gap-2">
              <dt className="text-muted-foreground text-xs">
                {label} · {formatNumber(samples)} page loads
              </dt>
              <dd className="tabular font-semibold">
                {value === null ? "—" : formatVital(metric as Metric, value)}
              </dd>
            </div>
            <div
              aria-hidden
              className="bg-muted h-2 overflow-hidden rounded-sm"
            >
              <div
                className={cn("h-full rounded-r-sm", fill)}
                style={{ width: `${((value ?? 0) / max) * 100}%` }}
              />
            </div>
          </div>
        ))}
      </dl>
    </div>
  );
}

/** The change with its verdict in words, so it never depends on color. */
function Change({ change }: { change: VitalChange }) {
  const label = formatChange(change);

  if (label === null) {
    return <span className="text-muted-foreground">Not enough data</span>;
  }

  const { verdict } = change;
  const icon =
    verdict === "same"
      ? MinusSignIcon
      : verdict === "worse"
        ? ArrowUpRight01Icon
        : ArrowDownRight01Icon;

  return (
    <span
      className={cn(
        "tabular inline-flex items-center gap-1 font-medium whitespace-nowrap",
        TEXT[verdict],
      )}
    >
      <HugeiconsIcon
        strokeWidth={2}
        icon={icon}
        className="size-3.5"
        aria-hidden
      />
      {verdict === "same" ? "No clear change" : `${label} ${verdict}`}
    </span>
  );
}

function RouteChanges({
  routes,
}: {
  routes: (VitalChange & { path: string })[];
}) {
  const { setFilter } = useAnalyticsFilters();

  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>Page</TableHead>
          <TableHead>Metric</TableHead>
          <TableHead className="text-right">Before</TableHead>
          <TableHead className="text-right">After</TableHead>
          <TableHead className="text-right">Change</TableHead>
          <TableHead className="text-right">Page loads</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {routes.map((r) => (
          <TableRow key={`${r.path}-${r.metric}`}>
            <TableCell className="font-mono text-xs">
              <button
                type="button"
                className="text-left hover:underline"
                title={`Show only ${r.path}`}
                onClick={() =>
                  setFilter("path", { op: "is", values: [r.path] })
                }
              >
                {r.path}
              </button>
            </TableCell>
            <TableCell>{r.metric}</TableCell>
            {[r.before, r.after].map((value, i) => (
              <TableCell key={i} className="tabular text-right">
                {value === null ? "—" : formatVital(r.metric as Metric, value)}
              </TableCell>
            ))}
            <TableCell className="text-right">
              <Change change={r} />
            </TableCell>
            <TableCell className="tabular text-right">
              {formatNumber(r.beforeSamples)} → {formatNumber(r.afterSamples)}
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
