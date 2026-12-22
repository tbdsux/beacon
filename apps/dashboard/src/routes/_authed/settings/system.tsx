import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute, redirect } from "@tanstack/react-router";
import { toast } from "sonner";
import { PageHeader } from "@/components/layout/page-header";
import { QueryError } from "@/components/query-error";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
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
import { errorMessage } from "@/lib/errors";
import { formatNumber } from "@/lib/format";
import { orpc } from "@/lib/orpc-client";

export const Route = createFileRoute("/_authed/settings/system")({
  beforeLoad: ({ context }) => {
    if (context.user.role !== "superadmin") {
      throw redirect({ to: "/" });
    }
  },
  head: () => ({ meta: [{ title: "System · Beacon" }] }),
  component: SystemPage,
});

const bytes = (n: number) =>
  n < 1024 ** 2
    ? `${(n / 1024).toFixed(0)} KB`
    : n < 1024 ** 3
      ? `${(n / 1024 ** 2).toFixed(1)} MB`
      : `${(n / 1024 ** 3).toFixed(2)} GB`;

function SystemPage() {
  const queryClient = useQueryClient();
  const health = useQuery({
    ...orpc.system.health.queryOptions(),
    refetchInterval: 10_000,
  });
  const queues = useQuery({
    ...orpc.system.queues.queryOptions(),
    refetchInterval: 5000,
  });
  const retry = useMutation(
    orpc.system.retryJob.mutationOptions({
      onSuccess: () =>
        queryClient.invalidateQueries({ queryKey: orpc.system.queues.key() }),
      onError: (e) => toast.error(errorMessage(e)),
    }),
  );
  const ingest = health.data?.ingest;

  return (
    <>
      <PageHeader
        title="System"
        description="Storage, ingestion buffers and background queues."
      />
      {!health.data ? (
        health.isError ? (
          <QueryError error={health.error} />
        ) : (
          <Skeleton className="h-48" />
        )
      ) : (
        <div className="grid gap-6 lg:grid-cols-3">
          <Card>
            <CardHeader>
              <CardTitle>Go ingest</CardTitle>
            </CardHeader>
            <CardContent className="grid gap-1 text-sm">
              {ingest ? (
                <>
                  <Row
                    label="Status"
                    value={
                      <Badge
                        variant={ingest.cacheLoaded ? "default" : "secondary"}
                      >
                        {ingest.cacheLoaded ? "Ready" : "Starting"}
                      </Badge>
                    }
                  />
                  <Row
                    label="Uptime"
                    value={`${Math.floor(ingest.uptimeSeconds / 3600)}h`}
                  />
                  <Row
                    label="Buffered"
                    value={`${ingest.events.queued} / ${formatNumber(ingest.events.capacity)}`}
                  />
                  <Row
                    label="Accepted"
                    value={formatNumber(ingest.events.accepted)}
                  />
                  <Row
                    label="Flushed"
                    value={formatNumber(ingest.events.flushed)}
                  />
                  <Row
                    label="Dropped"
                    value={formatNumber(
                      ingest.events.dropped +
                        ingest.webVitals.dropped +
                        (ingest.jsErrors?.dropped ?? 0),
                    )}
                  />
                  <Row
                    label="Flush errors"
                    value={
                      ingest.events.flushErrors +
                      ingest.webVitals.flushErrors +
                      (ingest.jsErrors?.flushErrors ?? 0)
                    }
                  />
                </>
              ) : (
                <p className="text-destructive">Ingest service unreachable</p>
              )}
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>ClickHouse</CardTitle>
            </CardHeader>
            <CardContent className="grid gap-1 text-sm">
              {health.data.clickhouse.map((t) => (
                <Row
                  key={t.table}
                  label={t.table}
                  value={`${formatNumber(t.rows)} rows · ${bytes(t.bytes)}`}
                />
              ))}
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>Postgres & Redis</CardTitle>
            </CardHeader>
            <CardContent className="grid gap-1 text-sm">
              <Row
                label="Postgres size"
                value={bytes(health.data.postgresBytes)}
              />
              <Row label="Redis memory" value={health.data.redis.usedMemory} />
              <Row
                label="Eviction policy"
                value={
                  <Badge
                    variant="secondary"
                    tone={
                      health.data.redis.policy === "noeviction"
                        ? "neutral"
                        : "destructive"
                    }
                  >
                    {health.data.redis.policy}
                  </Badge>
                }
              />
            </CardContent>
          </Card>
        </div>
      )}
      <h2 className="text-muted-foreground mt-8 mb-3 text-xs font-medium tracking-wide uppercase">
        Queues
      </h2>
      <div className="grid gap-6">
        {queues.isPending && <Skeleton className="h-32" />}
        {queues.isError && !queues.data && <QueryError error={queues.error} />}
        {queues.data?.map((q) => (
          <Card key={q.name}>
            <CardHeader className="flex flex-row items-center justify-between">
              <CardTitle className="font-mono">{q.name}</CardTitle>
              <div className="flex flex-wrap gap-1 text-xs">
                <Badge
                  variant="outline"
                  tone={q.workers > 0 ? "neutral" : "destructive"}
                >
                  {q.workers} {q.workers === 1 ? "worker" : "workers"}
                </Badge>
                {Object.entries(q.counts).map(([k, v]) => (
                  <Badge
                    key={k}
                    variant="outline"
                    tone={k === "failed" && v > 0 ? "destructive" : "neutral"}
                  >
                    {k} {v}
                  </Badge>
                ))}
              </div>
            </CardHeader>
            <CardContent className="grid gap-3">
              <p className="text-muted-foreground text-xs">
                Schedules:{" "}
                {q.schedulers
                  .map((s) => `${s.name} (${s.pattern})`)
                  .join(", ") || "none"}
              </p>
              {q.failed.length > 0 && (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Job</TableHead>
                      <TableHead>Reason</TableHead>
                      <TableHead>Attempts</TableHead>
                      <TableHead />
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {q.failed.map((job) => (
                      <TableRow key={job.id}>
                        <TableCell className="font-mono text-xs">
                          {job.name}
                        </TableCell>
                        <TableCell
                          className="max-w-md truncate"
                          title={job.reason}
                        >
                          {job.reason}
                        </TableCell>
                        <TableCell>{job.attempts}</TableCell>
                        <TableCell className="text-right">
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={
                              retry.isPending &&
                              retry.variables.jobId === job.id &&
                              retry.variables.queue === q.name
                            }
                            onClick={() =>
                              retry.mutate({ queue: q.name, jobId: job.id })
                            }
                          >
                            Retry
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </CardContent>
          </Card>
        ))}
      </div>
    </>
  );
}

function Row({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-2">
      <span className="text-muted-foreground">{label}</span>
      <span className="tabular">{value}</span>
    </div>
  );
}
