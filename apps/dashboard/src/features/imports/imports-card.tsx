import {
  Delete02Icon,
  PlusSignIcon,
  RefreshIcon,
} from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { QueryError } from "@/components/query-error";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import { Meter } from "@/components/ui/meter";
import { Skeleton } from "@/components/ui/skeleton";
import { errorMessage } from "@/lib/errors";
import { formatDay, formatNumber } from "@/lib/format";
import { orpc, type client } from "@/lib/orpc-client";
import { ImportDialog } from "./import-dialog";
import { IMPORT_SOURCE_LABELS } from "./import-sources";

type Import = Awaited<ReturnType<typeof client.imports.list>>[number];

const isActive = (i: Import) =>
  i.status === "pending" || i.status === "running";

export function ImportsCard({ websiteId }: { websiteId: string }) {
  const queryClient = useQueryClient();
  const imports = useQuery({
    ...orpc.imports.list.queryOptions({ input: { websiteId } }),
    refetchInterval: (q) => (q.state.data?.some(isActive) ? 2000 : false),
  });
  const running = imports.data?.some(isActive) ?? false;

  // The overview was loaded before the import ended, which may also have lost access to Google.
  useEffect(() => {
    if (!running) {
      void queryClient.invalidateQueries({ queryKey: orpc.analytics.key() });
      void queryClient.invalidateQueries({ queryKey: orpc.google.key() });
    }
  }, [running, queryClient]);

  return (
    <Card>
      <CardHeader>
        <CardTitle>Import history</CardTitle>
        <CardDescription>
          Bring daily totals from Google Analytics 4, Plausible or Umami. The
          overview shows them for the days before Beacon&apos;s own first event.
        </CardDescription>
      </CardHeader>
      <CardContent className="grid gap-4">
        {!imports.data &&
          (imports.isError ? (
            <QueryError error={imports.error} />
          ) : (
            <Skeleton className="h-16" />
          ))}
        {imports.data && imports.data.length > 0 && (
          <ul className="divide-y rounded-lg border">
            {imports.data.map((i) => (
              <ImportItem key={i.id} item={i} />
            ))}
          </ul>
        )}
        <ImportDialog
          websiteId={websiteId}
          trigger={
            <Button className="w-fit" disabled={running}>
              <HugeiconsIcon
                strokeWidth={2}
                icon={PlusSignIcon}
                className="size-4"
              />{" "}
              Import data
            </Button>
          }
        />
      </CardContent>
    </Card>
  );
}

const STATUS = {
  pending: { label: "Queued", tone: "neutral" },
  running: { label: "Importing", tone: "info" },
  completed: { label: "Imported", tone: "success" },
  failed: { label: "Failed", tone: "destructive" },
} as const;

function ImportItem({ item }: { item: Import }) {
  const queryClient = useQueryClient();
  const refresh = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: orpc.imports.key() }),
      queryClient.invalidateQueries({ queryKey: orpc.analytics.key() }),
    ]);
  const retry = useMutation(
    orpc.imports.retry.mutationOptions({
      onSuccess: refresh,
      onError: (e) => toast.error(errorMessage(e)),
    }),
  );
  const remove = useMutation(
    orpc.imports.remove.mutationOptions({
      onSuccess: async () => {
        await refresh();
        toast.success("Import deleted");
      },
      onError: (e) => toast.error(errorMessage(e)),
    }),
  );
  const status = STATUS[item.status];
  const notes = item.issues.length;

  return (
    <li className="grid gap-2 p-4 text-sm">
      <div className="flex items-start gap-3">
        <div className="grid min-w-0 flex-1 gap-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-medium">
              {IMPORT_SOURCE_LABELS[item.source]}
            </span>
            <Badge variant="outline" tone={status.tone}>
              {status.label}
            </Badge>
          </div>
          <p className="text-muted-foreground truncate" title={item.label}>
            {item.label}
          </p>
        </div>
        {item.status === "failed" && (
          <Button
            variant="outline"
            size="sm"
            disabled={retry.isPending}
            onClick={() => retry.mutate({ importId: item.id })}
          >
            <HugeiconsIcon
              strokeWidth={2}
              icon={RefreshIcon}
              className="size-4"
            />{" "}
            Retry
          </Button>
        )}
        <ConfirmDialog
          trigger={
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={`Delete the import from ${IMPORT_SOURCE_LABELS[item.source]}`}
            >
              <HugeiconsIcon
                strokeWidth={2}
                icon={Delete02Icon}
                className="size-4"
              />
            </Button>
          }
          title="Delete this import?"
          description="Everything it brought in is removed from the dashboard. Data Beacon collected itself is not touched, and you can import again."
          action="Delete import"
          onConfirm={() => remove.mutateAsync({ importId: item.id })}
        />
      </div>
      {isActive(item) && (
        <div className="grid gap-1.5">
          <Meter value={item.progress} aria-label="Import progress" />
          <p className="text-muted-foreground text-xs">
            {item.resumeAt
              ? `Waiting for the source's quota. Goes on at ${item.resumeAt.toLocaleTimeString("en", { timeStyle: "short" })}.`
              : `${item.progress}%, ${formatNumber(item.rowsImported, true)} rows so far. You can leave this page.`}
          </p>
        </div>
      )}
      {item.status === "completed" && (
        <p className="text-muted-foreground">
          {item.startDate && item.endDate
            ? `${formatDay(item.startDate)} to ${formatDay(item.endDate)}, ${formatNumber(item.rowsImported, true)} rows`
            : "The data retention setting has deleted all of its days."}
        </p>
      )}
      {item.error && <p className="text-destructive">{item.error}</p>}
      {notes > 0 && (
        <Collapsible>
          <CollapsibleTrigger className="text-muted-foreground text-xs underline underline-offset-3">
            {item.rowsSkipped > 0
              ? `${formatNumber(item.rowsSkipped, true)} rows could not be read`
              : `${notes} ${notes === 1 ? "note" : "notes"}`}
          </CollapsibleTrigger>
          <CollapsibleContent>
            <ul className="text-muted-foreground mt-2 grid list-disc gap-1 pl-4 text-xs wrap-anywhere">
              {item.issues.map((issue) => (
                <li key={issue}>{issue}</li>
              ))}
            </ul>
          </CollapsibleContent>
        </Collapsible>
      )}
    </li>
  );
}
