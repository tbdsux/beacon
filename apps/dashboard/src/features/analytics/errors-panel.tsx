import type { JsError } from "@beacon/db-clickhouse";
import { useQuery } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";
import { QueryError } from "@/components/query-error";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { CopyBlock } from "@/features/websites/copy-block";
import { formatNumber } from "@/lib/format";
import { orpc } from "@/lib/orpc-client";
import { cn } from "@/lib/utils";
import { useAnalyticsFilters } from "./hooks/use-analytics-filters";

const time = (iso: string) => new Date(iso).toLocaleString();
/** Errors are grouped by message and source, so together they name one. */
const keyOf = (e: JsError) => `${e.message}\n${e.source}`;

export function ErrorsPanel({ enabled }: { enabled: boolean }) {
  const { queryInput } = useAnalyticsFilters();
  const [selected, setSelected] = useState<string | null>(null);
  const { data, isPending, error } = useQuery(
    orpc.analytics.jsErrors.queryOptions({ input: queryInput }),
  );

  if (isPending) {
    return <Skeleton className="h-64" />;
  }

  if (error && !data) {
    return <QueryError error={error} />;
  }

  // A pick from another range, filter or website falls back to the most frequent error.
  const current =
    data?.errors.find((e) => keyOf(e) === selected) ?? data?.errors[0];

  if (!data || !current) {
    return (
      <Card>
        <CardContent className="text-muted-foreground py-10 text-center text-sm">
          {enabled
            ? data?.unsupportedFilter
              ? "JavaScript errors can only be filtered by page, browser, browser version, OS, device and country."
              : "No JavaScript errors in this period."
            : 'Error tracking is off for this website. Enable it in Settings and add data-errors="true" to the snippet.'}
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="grid items-start gap-6 @4xl:grid-cols-[3fr_2fr]">
      <Card>
        <CardHeader>
          <CardTitle>JavaScript errors</CardTitle>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Error</TableHead>
                <TableHead className="text-right">Count</TableHead>
                <TableHead className="text-right">Page loads</TableHead>
                <TableHead className="text-right">Last seen</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {data.errors.map((e) => (
                <TableRow
                  key={keyOf(e)}
                  className={cn("cursor-pointer", e === current && "bg-muted")}
                  onClick={() => setSelected(keyOf(e))}
                >
                  <TableCell className="w-full max-w-0 min-w-40 text-xs">
                    {/* Keyboard access: Enter/Space click the button, which bubbles to the row. */}
                    <button
                      type="button"
                      className="block w-full truncate text-left font-mono"
                      aria-pressed={e === current}
                      title={e.message}
                    >
                      {e.message}
                    </button>
                    <span className="text-muted-foreground block truncate">
                      {e.source || "Unknown source"}
                    </span>
                  </TableCell>
                  <TableCell className="text-right">
                    {formatNumber(e.count)}
                  </TableCell>
                  <TableCell className="text-right">
                    {formatNumber(e.pageLoads)}
                  </TableCell>
                  <TableCell className="text-right">
                    {new Date(e.lastSeen).toLocaleDateString()}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
      <ErrorDetails error={current} />
    </div>
  );
}

function ErrorDetails({ error }: { error: JsError }) {
  const { setFilter } = useAnalyticsFilters();

  return (
    <Card>
      <CardHeader>
        <CardTitle className="font-mono text-sm break-words">
          {error.message}
        </CardTitle>
      </CardHeader>
      <CardContent className="grid grid-cols-1 gap-4 text-sm">
        <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2">
          <Detail label="Source">
            <span className="font-mono text-xs break-all">
              {error.source
                ? `${error.source}:${error.line}:${error.column}`
                : "Unknown"}
            </span>
          </Detail>
          <Detail label="First seen">{time(error.firstSeen)}</Detail>
          <Detail label="Last seen">{time(error.lastSeen)}</Detail>
          <Detail label="Pages">
            {error.pages.map((path) => (
              <button
                key={path}
                type="button"
                className="block font-mono text-xs leading-5 break-all hover:underline"
                title={`Filter by ${path}`}
                onClick={() => setFilter("path", { op: "is", values: [path] })}
              >
                {path}
              </button>
            ))}
          </Detail>
          <Detail label="Browsers">{error.browsers.join(", ")}</Detail>
        </dl>
        {error.stack && <CopyBlock label="stack trace" code={error.stack} />}
      </CardContent>
    </Card>
  );
}

function Detail({ label, children }: { label: string; children: ReactNode }) {
  return (
    <>
      <dt className="text-muted-foreground">{label}</dt>
      <dd>{children}</dd>
    </>
  );
}
