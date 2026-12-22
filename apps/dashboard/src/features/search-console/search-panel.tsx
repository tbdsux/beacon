import { Cancel01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { useQuery } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";
import { QueryError } from "@/components/query-error";
import { Button } from "@/components/ui/button";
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
import { useAnalyticsFilters } from "@/features/analytics/hooks/use-analytics-filters";
import {
  GoogleConnectButton,
  GoogleNotConfigured,
} from "@/features/google/google-connection";
import { formatNumber, formatPercent } from "@/lib/format";
import { orpc } from "@/lib/orpc-client";
import { PropertyForm } from "./property-form";
import { SyncStatus } from "./sync-status";
import { useSearchConsole } from "./use-search-console";

type Dimension = "query" | "page";

/** Clicking a query lists its pages, and the other way round. */
interface Selection {
  by: Dimension;
  value: string;
}

const formatPosition = (position: number) => position.toFixed(1);

export function SearchPanel({ canManage }: { canManage: boolean }) {
  const { websiteId } = useAnalyticsFilters();
  const { google, link, error } = useSearchConsole(websiteId);

  if (error) {
    return <QueryError error={error} />;
  }

  if (!google || link === undefined) {
    return <Skeleton className="h-96" />;
  }

  if (!link) {
    return (
      <SearchSetup>
        {!google.configured ? (
          <GoogleNotConfigured />
        ) : !canManage ? (
          <p className="text-muted-foreground text-sm">
            Someone who can manage this website can connect it in its settings.
          </p>
        ) : google.searchConsole === "connected" ? (
          <PropertyForm websiteId={websiteId} linked={null} />
        ) : (
          <GoogleConnectButton websiteId={websiteId} service="search_console">
            Connect Search Console
          </GoogleConnectButton>
        )}
      </SearchSetup>
    );
  }

  return (
    <div className="grid grid-cols-1 gap-6">
      <Card>
        <CardContent className="grid gap-3">
          <SyncStatus
            websiteId={websiteId}
            link={link}
            canSync={canManage && google.searchConsole === "connected"}
          />
          {google.searchConsole !== "connected" && (
            <div className="flex flex-wrap items-center gap-3">
              <p className="text-warning flex-1 basis-72 text-sm">
                {google.searchConsole === "reconnect"
                  ? "Beacon's access to Search Console was revoked or has expired."
                  : "Search Console is disconnected."}{" "}
                What was read before stays here, but new days are missing.
              </p>
              {canManage && google.configured && (
                <GoogleConnectButton
                  websiteId={websiteId}
                  service="search_console"
                >
                  Reconnect
                </GoogleConnectButton>
              )}
            </div>
          )}
        </CardContent>
      </Card>
      <SearchReport />
    </div>
  );
}

function SearchSetup({ children }: { children: ReactNode }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>See what people search for</CardTitle>
        <CardDescription>
          Google Search Console knows which searches showed this site, how often
          they were clicked and where it ranked. Beacon reads that once a day
          and shows it here.
        </CardDescription>
      </CardHeader>
      <CardContent className="max-w-xl">{children}</CardContent>
    </Card>
  );
}

function SearchReport() {
  const { queryInput, search } = useAnalyticsFilters();
  const { websiteId, from, to } = queryInput;
  const [selected, setSelected] = useState<Selection | null>(null);
  const totals = useQuery(
    orpc.searchConsole.totals.queryOptions({ input: { websiteId, from, to } }),
  );

  if (totals.isError && !totals.data) {
    return <QueryError error={totals.error} />;
  }

  const data = totals.data;
  const withheld =
    data && data.clicks > 0
      ? Math.max(0, 1 - data.namedClicks / data.clicks)
      : 0;
  const toggle = (next: Selection) =>
    setSelected((prev) =>
      prev?.by === next.by && prev.value === next.value ? null : next,
    );

  return (
    <>
      <Card className="gap-0 overflow-hidden py-0">
        <dl className="grid grid-cols-2 @3xl:grid-cols-4">
          {(
            [
              ["Clicks", data && formatNumber(data.clicks)],
              ["Impressions", data && formatNumber(data.impressions)],
              ["CTR", data && formatPercent(data.ctr)],
              [
                "Average position",
                data &&
                  (data.impressions > 0 ? formatPosition(data.position) : "–"),
              ],
            ] as const
          ).map(([label, value]) => (
            <div key={label} className="grid gap-1 px-5 py-4 @5xl:px-6">
              <dt className="text-muted-foreground text-sm">{label}</dt>
              <dd className="tabular text-2xl font-semibold tracking-tight">
                {value ?? <Skeleton className="h-8 w-20" />}
              </dd>
            </div>
          ))}
        </dl>
        <p className="text-muted-foreground border-t px-5 py-3 text-xs @5xl:px-6">
          Google counts its days in Pacific time and publishes them two to three
          days late.{" "}
          {withheld >= 0.005
            ? `It keeps rare queries to itself: ${formatPercent(withheld)} of these clicks came from queries that are not listed.`
            : "It keeps rare queries to itself, so the list can be shorter than the totals."}
          {Object.keys(search.filters).length > 0 &&
            " The dashboard's filters don't apply to this tab."}
        </p>
      </Card>
      <div className="grid grid-cols-1 items-start gap-6 @5xl:grid-cols-2">
        {(["query", "page"] as const).map((by) => (
          <SearchTable
            // A new list starts at its first rows again.
            key={`${by} ${selected && selected.by !== by ? selected.value : ""}`}
            by={by}
            within={selected && selected.by !== by ? selected.value : null}
            selected={selected?.by === by ? selected.value : null}
            onSelect={(value) => toggle({ by, value })}
            onClear={() => setSelected(null)}
          />
        ))}
      </div>
    </>
  );
}

const FIRST_ROWS = 25;
const MAX_ROWS = 1000;

const NAMES = {
  query: { title: "Top queries", within: "Queries for", column: "Query" },
  page: { title: "Top pages", within: "Pages for", column: "Page" },
} as const;

/** Pages are full URLs; the scheme only takes up room. */
const shorten = (value: string) => value.replace(/^https?:\/\//, "");

function SearchTable({
  by,
  within,
  selected,
  onSelect,
  onClear,
}: {
  by: Dimension;
  /** The selected row of the other table, which narrows this one. */
  within: string | null;
  selected: string | null;
  onSelect: (value: string) => void;
  onClear: () => void;
}) {
  const { queryInput } = useAnalyticsFilters();
  const { websiteId, from, to } = queryInput;
  const [limit, setLimit] = useState(FIRST_ROWS);
  const { data, isPending, error } = useQuery(
    orpc.searchConsole.rows.queryOptions({
      input: {
        websiteId,
        from,
        to,
        by,
        limit,
        ...(within !== null && { within }),
      },
      // Keeps the rows in place while "Show more" loads.
      placeholderData: (prev) => prev,
    }),
  );
  const names = NAMES[by];

  return (
    <Card className="gap-0 overflow-hidden py-0">
      <CardHeader className="flex min-h-12 items-center justify-between gap-2 border-b px-4 py-2 [.border-b]:pb-2">
        <CardTitle className="min-w-0 truncate text-sm" title={within ?? ""}>
          {within === null
            ? names.title
            : `${names.within} ${by === "page" ? `“${within}”` : shorten(within)}`}
        </CardTitle>
        {within !== null && (
          <Button variant="ghost" size="sm" onClick={onClear}>
            <HugeiconsIcon
              strokeWidth={2}
              icon={Cancel01Icon}
              className="size-4"
            />{" "}
            Show all
          </Button>
        )}
      </CardHeader>
      <CardContent className="px-0">
        {isPending && <Skeleton className="m-3 h-72" />}
        {error && !data && <QueryError error={error} className="m-3 w-auto" />}
        {data?.length === 0 && (
          <p className="text-muted-foreground px-4 py-16 text-center text-sm">
            {within === null
              ? "Google has no data for this period"
              : "Google names none here"}
          </p>
        )}
        {data && data.length > 0 && (
          <Table className="min-w-130 table-fixed">
            <TableHeader>
              <TableRow>
                <TableHead className="pl-4">{names.column}</TableHead>
                <TableHead className="w-18 text-right">Clicks</TableHead>
                <TableHead className="w-24 text-right">Impressions</TableHead>
                <TableHead className="w-16 text-right">CTR</TableHead>
                <TableHead className="w-20 pr-4 text-right">Position</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {data.map((row) => (
                <TableRow
                  key={row.value}
                  data-state={row.value === selected ? "selected" : undefined}
                >
                  <TableCell className="pl-4">
                    <button
                      type="button"
                      className="block w-full truncate text-left hover:underline"
                      title={row.value}
                      aria-pressed={row.value === selected}
                      onClick={() => onSelect(row.value)}
                    >
                      {by === "page" ? shorten(row.value) : row.value}
                    </button>
                  </TableCell>
                  <TableCell className="tabular text-right font-medium">
                    {formatNumber(row.clicks)}
                  </TableCell>
                  <TableCell className="tabular text-right">
                    {formatNumber(row.impressions)}
                  </TableCell>
                  <TableCell className="tabular text-right">
                    {formatPercent(row.ctr)}
                  </TableCell>
                  <TableCell className="tabular pr-4 text-right">
                    {formatPosition(row.position)}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
        {data && data.length >= limit && limit < MAX_ROWS && (
          <div className="border-t p-2 text-center">
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setLimit(Math.min(limit * 4, MAX_ROWS))}
            >
              Show more
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
