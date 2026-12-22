import { LiveStreaming02Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { QueryError } from "@/components/query-error";
import { ColumnsMenu } from "@/components/table/columns-menu";
import { Badge } from "@/components/ui/badge";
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
import { countryLabel, formatNumber } from "@/lib/format";
import { orpc } from "@/lib/orpc-client";

const TYPE_LABELS: Record<number, string> = {
  1: "pageview",
  2: "event",
  3: "identify",
  4: "outbound",
  5: "download",
  7: "404",
  8: "form",
};

const COLUMNS = [
  { id: "type", label: "Type" },
  { id: "visitor", label: "Visitor" },
  { id: "location", label: "Location" },
  { id: "device", label: "Device" },
];

/** Polls recent events so a fresh install can be verified within seconds. */
export function LivePanel({ websiteId }: { websiteId: string }) {
  const events = useQuery({
    ...orpc.analytics.liveStream.queryOptions({ input: { websiteId } }),
    refetchInterval: 3000,
  });
  const realtime = useQuery({
    ...orpc.analytics.realtime.queryOptions({ input: { websiteId } }),
    refetchInterval: 10_000,
  });
  const [hidden, setHidden] = useState<ReadonlySet<string>>(new Set());
  const show = (id: string) => !hidden.has(id);

  return (
    <div className="grid gap-6 @4xl:grid-cols-[1fr_320px]">
      <Card>
        <CardHeader className="flex flex-row flex-wrap items-center justify-between">
          <CardTitle className="flex items-center gap-2">
            <HugeiconsIcon
              strokeWidth={2}
              icon={LiveStreaming02Icon}
              className="size-4 animate-pulse text-brand"
            />{" "}
            Live event stream
          </CardTitle>
          <div className="flex items-center gap-3">
            <span className="text-muted-foreground text-xs">
              Last 24 hours · refreshes every 3s
            </span>
            <ColumnsMenu
              columns={COLUMNS}
              hidden={hidden}
              onHiddenChange={setHidden}
            />
          </div>
        </CardHeader>
        <CardContent>
          {!events.data ? (
            events.isError ? (
              <QueryError error={events.error} />
            ) : (
              <Skeleton className="h-40" />
            )
          ) : events.data.length === 0 ? (
            <div className="text-muted-foreground py-10 text-center text-sm">
              Waiting for the first event… Open your site in another tab: events
              appear here within a few seconds of the tracker loading.
            </div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Time</TableHead>
                  {show("type") && <TableHead>Type</TableHead>}
                  <TableHead>Page / event</TableHead>
                  {show("visitor") && <TableHead>Visitor</TableHead>}
                  {show("location") && <TableHead>Location</TableHead>}
                  {show("device") && <TableHead>Device</TableHead>}
                </TableRow>
              </TableHeader>
              <TableBody>
                {events.data.map((e, i) => (
                  <TableRow key={`${e.createdAt}-${e.visitor}-${i}`}>
                    <TableCell>
                      {new Date(e.createdAt).toLocaleTimeString()}
                    </TableCell>
                    {show("type") && (
                      <TableCell>
                        <Badge
                          variant={e.eventType === 1 ? "secondary" : "default"}
                        >
                          {TYPE_LABELS[e.eventType] ?? e.eventType}
                        </Badge>
                      </TableCell>
                    )}
                    <TableCell
                      // w-full + max-w-0: on narrow containers this column takes the leftover width (min 96px) and truncates
                      className="w-full max-w-0 min-w-24 truncate font-mono text-xs @2xl:w-auto @2xl:max-w-64"
                    >
                      {e.eventName ? `${e.eventName} · ` : ""}
                      {e.urlPath}
                      {e.referrer && (
                        <span className="text-muted-foreground">
                          {" "}
                          ← {e.referrer}
                        </span>
                      )}
                    </TableCell>
                    {show("visitor") && (
                      <TableCell className="font-mono text-xs">
                        {e.visitor}
                      </TableCell>
                    )}
                    {show("location") && (
                      <TableCell>{countryLabel(e.country)}</TableCell>
                    )}
                    {show("device") && (
                      <TableCell>
                        {e.browser} · {e.os} · {e.device}
                      </TableCell>
                    )}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Right now</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-3">
          {!realtime.data && realtime.isError ? (
            <QueryError error={realtime.error} />
          ) : (
            <div>
              <div className="tabular text-3xl font-semibold tracking-tight">
                {realtime.isPending ? (
                  <Skeleton className="h-9 w-16" />
                ) : (
                  formatNumber(realtime.data?.visitors ?? 0)
                )}
              </div>
              <div className="text-muted-foreground text-xs">
                visitors in the last 5 minutes
              </div>
            </div>
          )}
          <ul className="grid gap-1 text-sm">
            {realtime.data?.pages.map((p) => (
              <li key={p.value} className="flex justify-between gap-2">
                <span className="truncate font-mono text-xs">{p.value}</span>
                <span className="tabular">{p.visitors}</span>
              </li>
            ))}
          </ul>
        </CardContent>
      </Card>
    </div>
  );
}
