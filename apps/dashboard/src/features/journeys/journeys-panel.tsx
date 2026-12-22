import {
  ArrowRight02Icon,
  Login01Icon,
  Logout01Icon,
} from "@hugeicons/core-free-icons";
import { HugeiconsIcon, type IconSvgElement } from "@hugeicons/react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import { Fragment, useRef, type ReactNode } from "react";
import { QueryError } from "@/components/query-error";
import {
  Card,
  CardContent,
  CardDescription,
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
import { useAnalyticsFilters } from "@/features/analytics/hooks/use-analytics-filters";
import { formatNumber, formatPercent } from "@/lib/format";
import { orpc } from "@/lib/orpc-client";
import { cn } from "@/lib/utils";

const ROUTE = "/websites/$websiteId";

/** Without a page in the URL, the most viewed one is shown. */
export function JourneysPanel({ page }: { page: string | undefined }) {
  const { queryInput } = useAnalyticsFilters();
  const heading = useRef<HTMLHeadingElement>(null);
  const pages = useQuery(
    orpc.analytics.journeyPages.queryOptions({ input: queryInput }),
  );
  const chosen = page ?? pages.data?.[0];
  // The clicked link is often gone from the new view: keep keyboard users next to it.
  const onMove = () => heading.current?.focus();

  if (!chosen) {
    return pages.isPending ? (
      <Skeleton className="h-96" />
    ) : pages.isError ? (
      <QueryError error={pages.error} />
    ) : (
      <Card>
        <CardContent className="text-muted-foreground py-10 text-center text-sm">
          No pageviews in this period
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="grid grid-cols-1 gap-6">
      <PageJourneyCard
        page={chosen}
        options={pages.data ?? []}
        heading={heading}
        onMove={onMove}
      />
      <TopPathsCard onMove={onMove} />
    </div>
  );
}

function PageJourneyCard({
  page,
  options,
  heading,
  onMove,
}: {
  page: string;
  options: string[];
  heading: React.RefObject<HTMLHeadingElement | null>;
  onMove: () => void;
}) {
  const { queryInput } = useAnalyticsFilters();
  const navigate = useNavigate({ from: ROUTE });
  const { data, error, isPlaceholderData } = useQuery({
    ...orpc.analytics.pageJourney.queryOptions({
      input: { ...queryInput, page },
    }),
    placeholderData: keepPreviousData,
  });
  const total = Math.max(1, data?.visits ?? 0);
  // One scale for both sides, so their bars compare.
  const max = Math.max(
    1,
    ...(data
      ? [data.entered, data.left, ...data.before.map((p) => p.visits)]
      : []),
    ...(data?.after.map((p) => p.visits) ?? []),
  );
  const row = (visits: number) => ({ visits, total, max });

  return (
    <Card>
      <CardHeader className="flex flex-wrap items-start justify-between gap-3">
        <div className="grid gap-1">
          <CardTitle>Before and after a page</CardTitle>
          <CardDescription>
            Where visits came from and went next, on your site. Click a page to
            move to it.
          </CardDescription>
        </div>
        <Select
          value={page}
          onValueChange={(next) =>
            void navigate({
              search: (prev) => ({ ...prev, page: next ?? undefined }),
              resetScroll: false,
            })
          }
        >
          <SelectTrigger
            className="w-full max-w-72 font-mono text-xs"
            aria-label="Page"
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {[...new Set([page, ...options])].map((path) => (
              <SelectItem key={path} value={path} className="font-mono text-xs">
                {path}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </CardHeader>
      <CardContent className="grid grid-cols-1 gap-4">
        {error && !data && <QueryError error={error} />}
        <div
          aria-busy={isPlaceholderData}
          className={cn(
            "grid grid-cols-1 items-start gap-4 transition-opacity @3xl:grid-cols-[minmax(0,1fr)_12rem_minmax(0,1fr)]",
            isPlaceholderData && "opacity-60",
          )}
        >
          <div
            aria-live="polite"
            className="bg-brand/10 border-brand/30 relative grid gap-1 rounded-lg border p-4 text-center @3xl:col-start-2 @3xl:row-start-1 @3xl:mt-7"
          >
            <h3
              ref={heading}
              tabIndex={-1}
              className="scroll-mt-24 rounded-sm font-mono text-xs break-all outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
            >
              {page}
            </h3>
            {data ? (
              <>
                <p className="tabular text-3xl font-semibold tracking-tight">
                  {formatNumber(data.visits)}
                </p>
                <p className="text-muted-foreground text-xs">
                  {data.visits === 1 ? "visit" : "visits"} saw this page
                </p>
              </>
            ) : (
              !error && <Skeleton className="h-14" />
            )}
          </div>
          {data ? (
            <>
              <Side
                title="Before"
                className="@3xl:col-start-1 @3xl:row-start-1"
              >
                <EdgeRow
                  icon={Login01Icon}
                  label="Entered here"
                  {...row(data.entered)}
                />
                {data.before.map((p) => (
                  <PageRow
                    key={p.path}
                    path={p.path}
                    onMove={onMove}
                    {...row(p.visits)}
                  />
                ))}
              </Side>
              <Side title="After" className="@3xl:col-start-3 @3xl:row-start-1">
                <EdgeRow
                  icon={Logout01Icon}
                  label="Left here"
                  {...row(data.left)}
                />
                {data.after.map((p) => (
                  <PageRow
                    key={p.path}
                    path={p.path}
                    onMove={onMove}
                    {...row(p.visits)}
                  />
                ))}
              </Side>
            </>
          ) : (
            !error && (
              <>
                <Skeleton className="h-72 @3xl:col-start-1 @3xl:row-start-1" />
                <Skeleton className="h-72 @3xl:col-start-3 @3xl:row-start-1" />
              </>
            )
          )}
        </div>
        <p className="text-muted-foreground text-xs">
          Up to ten pages on each side. A visit that came back to this page
          counts once for every page next to it, so shares can add up to more
          than 100%.
        </p>
      </CardContent>
    </Card>
  );
}

function Side({
  title,
  className,
  children,
}: {
  title: string;
  className: string;
  children: ReactNode;
}) {
  return (
    <section className={cn("grid grid-cols-1 gap-0.5", className)}>
      <h4 className="text-muted-foreground flex justify-between px-3 pb-1.5 text-xs font-medium tracking-wide uppercase">
        <span>{title}</span>
        <span>Visits</span>
      </h4>
      {children}
    </section>
  );
}

interface RowNumbers {
  visits: number;
  /** What `visits` is a share of. */
  total: number;
  /** The visits a full-width bar stands for. */
  max: number;
}

const ROW =
  "group relative flex min-h-9 items-center justify-between gap-4 rounded-lg px-3 text-sm";

function Bar({ visits, max, className }: RowNumbers & { className?: string }) {
  return (
    <span
      aria-hidden
      className={cn(
        "bg-brand/10 group-hover:bg-brand/20 absolute inset-y-0 left-0 rounded-lg transition-colors",
        className,
      )}
      style={{ width: `${(visits / max) * 100}%` }}
    />
  );
}

function Numbers({ visits, total }: RowNumbers) {
  return (
    <span className="tabular relative flex shrink-0 gap-2">
      <span className="font-medium">{formatNumber(visits)}</span>
      <span className="text-muted-foreground w-11 text-right">
        {formatPercent(visits / total)}
      </span>
    </span>
  );
}

/** Where visits started or ended: not a page, so not a link. */
function EdgeRow({
  icon,
  label,
  ...numbers
}: RowNumbers & { icon: IconSvgElement; label: string }) {
  return (
    <div className={ROW}>
      <Bar
        {...numbers}
        className="bg-muted-foreground/15 group-hover:bg-muted-foreground/15"
      />
      <span className="relative flex items-center gap-2 font-medium">
        <HugeiconsIcon strokeWidth={2} icon={icon} className="size-4" />
        {label}
      </span>
      <Numbers {...numbers} />
    </div>
  );
}

function PageRow({
  path,
  onMove,
  ...numbers
}: RowNumbers & { path: string; onMove: () => void }) {
  return (
    <PageLink path={path} onMove={onMove} className={ROW}>
      <Bar {...numbers} />
      <span className="relative truncate" title={path}>
        {path}
      </span>
      <Numbers {...numbers} />
    </PageLink>
  );
}

function PageLink({
  path,
  onMove,
  className,
  children,
}: {
  path: string;
  onMove: () => void;
  className: string;
  children: ReactNode;
}) {
  return (
    <Link
      from={ROUTE}
      to="."
      search={(prev) => ({ ...prev, page: path })}
      resetScroll={false}
      onClick={(e) => {
        // With a modifier key the page opens elsewhere, and this view stays as it is.
        if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) {
          onMove();
        }
      }}
      className={cn(
        "outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
        className,
      )}
    >
      {children}
    </Link>
  );
}

function TopPathsCard({ onMove }: { onMove: () => void }) {
  const { queryInput } = useAnalyticsFilters();
  const { data, error } = useQuery(
    orpc.analytics.topPaths.queryOptions({ input: queryInput }),
  );
  const total = Math.max(1, data?.visits ?? 0);
  const max = data?.paths[0]?.visits ?? 1;

  return (
    <Card>
      <CardHeader>
        <CardTitle>Most common paths</CardTitle>
        <CardDescription>
          The first four pages of a visit, as a share of all visits. A shorter
          path is a whole visit.
          {data && data.singlePage > 0 && (
            <>
              {" "}
              {formatPercent(data.singlePage / total)} of visits saw one page
              only and have no path.
            </>
          )}
        </CardDescription>
      </CardHeader>
      <CardContent>
        {error && !data && <QueryError error={error} />}
        {!data && !error && <Skeleton className="h-72" />}
        {data?.paths.length === 0 && (
          <p className="text-muted-foreground py-10 text-center text-sm">
            No visit saw more than one page in this period
          </p>
        )}
        <ol className="grid grid-cols-1 gap-0.5">
          {data?.paths.map((path) => (
            <li key={path.pages.join("\n")} className={cn(ROW, "py-1.5")}>
              <Bar visits={path.visits} total={total} max={max} />
              <span className="relative flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-1">
                {path.pages.map((page, i) => (
                  <Fragment key={i}>
                    {i > 0 && (
                      <HugeiconsIcon
                        strokeWidth={2}
                        icon={ArrowRight02Icon}
                        aria-label="then"
                        className="text-muted-foreground size-3.5 shrink-0"
                      />
                    )}
                    <PageLink
                      path={page}
                      onMove={onMove}
                      className="max-w-56 truncate rounded-sm hover:underline"
                    >
                      {page}
                    </PageLink>
                  </Fragment>
                ))}
              </span>
              <Numbers visits={path.visits} total={total} max={max} />
            </li>
          ))}
        </ol>
      </CardContent>
    </Card>
  );
}
