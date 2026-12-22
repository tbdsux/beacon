import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { QueryError } from "@/components/query-error";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { todayIn } from "@/features/analytics/date-range";
import { useAnalyticsFilters } from "@/features/analytics/hooks/use-analytics-filters";
import { CopyBlock } from "@/features/websites/copy-block";
import { formatNumber, formatPercent } from "@/lib/format";
import { orpc } from "@/lib/orpc-client";
import { RETENTION_PERIODS } from "@/lib/schemas/analytics";
import { cn } from "@/lib/utils";
import {
  cohortLabel,
  defaultPeriod,
  SHADES,
  shadeClass,
  type RetentionPeriod,
} from "./cohorts";

const PERIOD_LABELS: Record<RetentionPeriod, string> = {
  day: "Day",
  week: "Week",
  month: "Month",
};

const IDENTIFY_SAMPLE = `// On every page load while someone is signed in, with your own user id
beacon.identify("user_123");

// The same with the npm package
import { identify } from "@tbdhdev/beacon-sdk";
identify("user_123");`;

/** Without a period in the URL, one that suits the date range is used. */
export function RetentionPanel({
  period: picked,
}: {
  period: RetentionPeriod | undefined;
}) {
  const { queryInput, range, search } = useAnalyticsFilters();
  const navigate = useNavigate({ from: "/websites/$websiteId" });
  const period = picked ?? defaultPeriod(range);
  const { data, isPending, error } = useQuery(
    orpc.analytics.retention.queryOptions({ input: { ...queryInput, period } }),
  );
  const filtered = Object.keys(search.filters).length > 0;

  if (data && !data.identified) {
    return <NoIdentifiedUsers />;
  }

  return (
    <Card>
      <CardHeader className="flex flex-wrap items-start justify-between gap-3">
        <div className="grid max-w-prose gap-1">
          <CardTitle>Retention of signed-in users</CardTitle>
          <CardDescription>
            Of the users first seen in a {period}, the share active again in
            each {period} after it. Only users your site identified with{" "}
            <code className="font-mono text-xs">identify()</code> are counted:
            Beacon never follows anonymous visitors over time.
            {filtered &&
              " Filters pick users by the visit they were first identified in; all their later activity counts."}
          </CardDescription>
        </div>
        <Tabs
          value={period}
          onValueChange={(next) =>
            void navigate({
              search: (prev) => ({ ...prev, cohort: next as RetentionPeriod }),
              replace: true,
              resetScroll: false,
            })
          }
        >
          <TabsList aria-label="Group users by">
            {RETENTION_PERIODS.map((p) => (
              <TabsTrigger key={p} value={p} className="px-3">
                {PERIOD_LABELS[p]}
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>
      </CardHeader>
      <CardContent className="grid grid-cols-1 gap-4">
        {isPending && <Skeleton className="h-72" />}
        {error && !data && <QueryError error={error} />}
        {data?.listedFrom && (
          <p className="text-sm">
            This range has too many {period}s to list. The report starts at{" "}
            {new Intl.DateTimeFormat("en", {
              timeZone: "UTC",
              dateStyle: "medium",
            }).format(Date.parse(data.listedFrom))}
            {period !== "month" &&
              `; group by ${period === "day" ? "week or month" : "month"} to see earlier users`}
            .
          </p>
        )}
        {data?.cohorts.length === 0 && (
          <p className="text-muted-foreground py-10 text-center text-sm">
            {filtered
              ? "No user matching these filters was first seen in this period."
              : `No user was first seen in this period.${data.listedFrom ? "" : " Try a longer date range."}`}
          </p>
        )}
        {data && data.cohorts.length > 0 && (
          <CohortTable period={period} {...data} />
        )}
      </CardContent>
    </Card>
  );
}

interface Cohort {
  start: string;
  users: number;
  returned: number[];
  running: boolean;
}

// Outlined instead of filled: these numbers still grow, so their shade would mislead.
const RUNNING = "outline-1 -outline-offset-1 outline-dashed outline-brand";

function CohortTable({
  period,
  cohorts,
  deletedBefore,
}: {
  period: RetentionPeriod;
  cohorts: Cohort[];
  deletedBefore: string | null;
}) {
  const { timeZone } = useAnalyticsFilters();
  const cutoff = deletedBefore && todayIn(timeZone, Date.parse(deletedBefore));
  const date = new Intl.DateTimeFormat("en", { timeZone, dateStyle: "medium" });
  // The oldest cohort has been followed the longest.
  const columns = cohorts[0]?.returned.length ?? 0;

  return (
    <>
      {deletedBefore && (
        <Alert>
          <AlertTitle>Older events have been deleted</AlertTitle>
          <AlertDescription>
            This Beacon deletes events after a set number of days, so nothing
            before {date.format(Date.parse(deletedBefore))} is left. A user last
            seen before then who came back later counts as new, which makes the
            oldest cohorts look bigger than they were.
          </AlertDescription>
        </Alert>
      )}
      <Table className="w-auto border-separate border-spacing-0.5">
        <caption className="sr-only">
          Share of each cohort of identified users active again, by {period}
        </caption>
        <TableHeader>
          <TableRow className="hover:bg-transparent">
            <TableHead scope="col" className="bg-card sticky left-0 z-10">
              First seen
            </TableHead>
            <TableHead scope="col" className="text-right">
              Users
            </TableHead>
            {Array.from({ length: columns }, (_, i) => (
              <TableHead
                key={i}
                scope="col"
                className="min-w-17 text-center text-xs"
              >
                {PERIOD_LABELS[period]} {i + 1}
              </TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {cohorts.map((cohort) => (
            <TableRow key={cohort.start} className="hover:bg-transparent">
              <TableHead
                scope="row"
                className="bg-card sticky left-0 z-10 h-9 font-normal"
              >
                {cohortLabel(period, cohort.start)}
                {cutoff && cohort.start < cutoff && (
                  <span className="text-muted-foreground block text-xs">
                    partly deleted
                  </span>
                )}
                {cohort.running && cohort.returned.length === 0 && (
                  <span className="text-muted-foreground block text-xs">
                    so far
                  </span>
                )}
              </TableHead>
              <TableCell className="text-right font-medium">
                {formatNumber(cohort.users)}
              </TableCell>
              {cohort.returned.map((users, i) => (
                <ShareCell
                  key={i}
                  users={users}
                  of={cohort.users}
                  running={cohort.running && i === cohort.returned.length - 1}
                />
              ))}
            </TableRow>
          ))}
        </TableBody>
      </Table>
      <ul className="text-muted-foreground flex flex-wrap gap-x-4 gap-y-2 text-xs">
        {SHADES.map((shade) => (
          <li key={shade.label} className="flex items-center gap-1.5">
            <span
              aria-hidden
              className={cn("size-3.5 rounded-sm", shade.className)}
            />
            {shade.label}
          </li>
        ))}
        <li className="flex items-center gap-1.5">
          <span aria-hidden className={cn("size-3.5 rounded-sm", RUNNING)} />
          {PERIOD_LABELS[period]} still running, can only grow
        </li>
      </ul>
    </>
  );
}

function ShareCell({
  users,
  of,
  running,
}: {
  users: number;
  of: number;
  running: boolean;
}) {
  // A period in which nobody was new has no share to show.
  if (of === 0) {
    return (
      <TableCell className="text-muted-foreground text-center">
        <span aria-label="No users">–</span>
      </TableCell>
    );
  }

  const share = users / of;

  return (
    <TableCell
      title={`${formatNumber(users, true)} of ${formatNumber(of, true)} users`}
      className={cn(
        "rounded-sm text-center",
        running ? RUNNING : shadeClass(share),
      )}
    >
      {formatPercent(share)}
      {running && <span className="sr-only"> so far</span>}
    </TableCell>
  );
}

/** The site never called identify(), so there is nobody to follow. */
function NoIdentifiedUsers() {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Retention needs signed-in users</CardTitle>
        <CardDescription className="max-w-prose">
          Beacon gives anonymous visitors a new ID every day or month, so it
          can&apos;t tell whether they come back, and that is on purpose. For
          people who sign in to your site, you can send your own user id with{" "}
          <code className="font-mono text-xs">identify()</code>. This report
          then shows how many of them return.
        </CardDescription>
      </CardHeader>
      <CardContent className="grid max-w-prose grid-cols-1 gap-3">
        <CopyBlock
          code={IDENTIFY_SAMPLE}
          label="identify() example"
          language="javascript"
        />
        <p className="text-muted-foreground text-xs">
          Use an internal id, not an email address or a name. The id stays in
          memory in the browser, and Beacon never shows it here.
        </p>
      </CardContent>
    </Card>
  );
}
