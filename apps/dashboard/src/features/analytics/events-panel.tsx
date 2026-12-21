import { PROP_FILTER_PREFIX } from "@beacon/shared";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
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
import { formatNumber } from "@/lib/format";
import { orpc } from "@/lib/orpc-client";
import { cn } from "@/lib/utils";
import { useAnalyticsFilters } from "./hooks/use-analytics-filters";

export function EventsPanel() {
  const { queryInput, setFilter } = useAnalyticsFilters();
  const [selected, setSelected] = useState<string | null>(null);
  const events = useQuery(
    orpc.analytics.metrics.queryOptions({
      input: { ...queryInput, type: "events", limit: 100 },
    }),
  );
  // A pick from another range, filter or website falls back to the top event.
  const eventName =
    (events.data?.some((e) => e.value === selected)
      ? selected
      : events.data?.[0]?.value) ?? null;
  const props = useQuery({
    ...orpc.analytics.events.queryOptions({
      input: { ...queryInput, eventName: eventName ?? "-" },
    }),
    enabled: eventName !== null,
  });

  return (
    <div className="grid gap-6 @4xl:grid-cols-2">
      <Card>
        <CardHeader>
          <CardTitle>Custom events</CardTitle>
        </CardHeader>
        <CardContent>
          {!events.data ? (
            events.isError ? (
              <QueryError error={events.error} />
            ) : (
              <Skeleton className="h-40" />
            )
          ) : events.data.length === 0 ? (
            <p className="text-muted-foreground py-10 text-center text-sm">
              No custom events yet. Call{" "}
              <code className="font-mono">beacon.track(&quot;name&quot;)</code>{" "}
              or add <code className="font-mono">data-beacon-event</code> to an
              element.
            </p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Event</TableHead>
                  <TableHead className="text-right">Visitors</TableHead>
                  <TableHead className="text-right">Count</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {events.data.map((e) => (
                  <TableRow
                    key={e.value}
                    className={cn(
                      "cursor-pointer",
                      e.value === eventName && "bg-muted",
                    )}
                    onClick={() => setSelected(e.value)}
                  >
                    <TableCell className="font-mono text-xs">
                      {/* Keyboard access: Enter/Space click the button, which bubbles to the row. */}
                      <button
                        type="button"
                        className="text-left"
                        aria-pressed={e.value === eventName}
                      >
                        {e.value}
                      </button>
                    </TableCell>
                    <TableCell className="text-right">
                      {formatNumber(e.visitors)}
                    </TableCell>
                    <TableCell className="text-right">
                      {formatNumber(e.count)}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>
            Properties{" "}
            {eventName && (
              <span className="font-mono text-sm">· {eventName}</span>
            )}
          </CardTitle>
        </CardHeader>
        <CardContent>
          {props.isPending && eventName !== null && (
            <Skeleton className="h-40" />
          )}
          {props.isError && <QueryError error={props.error} />}
          {props.data?.length === 0 && (
            <p className="text-muted-foreground py-10 text-center text-sm">
              This event has no properties.
            </p>
          )}
          {props.data && props.data.length > 0 && (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Property</TableHead>
                  <TableHead>Value</TableHead>
                  <TableHead className="text-right">Count</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {props.data.map((p) => {
                  // A filter needs a value: an empty one is listed but cannot be picked.
                  const pick =
                    p.value === ""
                      ? undefined
                      : () =>
                          setFilter(`${PROP_FILTER_PREFIX}${p.key}`, {
                            op: "is",
                            values: [p.value],
                          });

                  return (
                    <TableRow
                      key={`${p.key}=${p.value}`}
                      className={cn(pick && "cursor-pointer")}
                      onClick={pick}
                    >
                      <TableCell className="font-mono text-xs">
                        {pick ? (
                          // Keyboard access: Enter/Space click the button, which bubbles to the row.
                          <button
                            type="button"
                            className="text-left"
                            title={`Filter by ${p.key} = ${p.value}`}
                          >
                            {p.key}
                          </button>
                        ) : (
                          p.key
                        )}
                      </TableCell>
                      <TableCell className="font-mono text-xs">
                        {p.value}
                      </TableCell>
                      <TableCell className="text-right">
                        {formatNumber(p.count)}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
