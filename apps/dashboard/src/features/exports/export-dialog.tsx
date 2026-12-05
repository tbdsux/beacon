import { Download01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { useAnalyticsFilters } from "@/features/analytics/hooks/use-analytics-filters";
import { errorMessage } from "@/lib/errors";
import { orpc } from "@/lib/orpc-client";

/** Queues a raw-event export for the selected range and polls until the worker finishes it. */
export function ExportDialog() {
  const { websiteId, range } = useAnalyticsFilters();
  const create = useMutation(
    orpc.exports.create.mutationOptions({
      onError: (e) => toast.error(errorMessage(e)),
    }),
  );
  const jobId = create.data?.jobId;
  const status = useQuery({
    ...orpc.exports.status.queryOptions({ input: { jobId: jobId ?? "" } }),
    enabled: jobId !== undefined,
    refetchInterval: (q) =>
      q.state.status === "error" ||
      q.state.data?.state === "completed" ||
      q.state.data?.state === "failed"
        ? false
        : 1500,
  });
  const failure = status.isError
    ? errorMessage(status.error)
    : status.data?.state === "failed"
      ? (status.data.error ?? "Unknown error")
      : null;
  const [open, setOpen] = useState(false);

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);

        if (!next) {
          create.reset();
        }
      }}
    >
      <DialogTrigger asChild>
        <Button variant="outline" size="sm">
          <HugeiconsIcon
            strokeWidth={2}
            icon={Download01Icon}
            className="size-4"
          />{" "}
          Export
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Export raw events</DialogTitle>
          <DialogDescription>
            Every event in the selected date range. Files are kept for 24 hours.
          </DialogDescription>
        </DialogHeader>
        {!jobId && (
          <div className="flex gap-2">
            {(["csv", "json"] as const).map((format) => (
              <Button
                key={format}
                disabled={create.isPending}
                onClick={() => create.mutate({ websiteId, ...range, format })}
              >
                {format === "csv" ? "CSV" : "JSON (NDJSON)"}
              </Button>
            ))}
          </div>
        )}
        {jobId && failure === null && status.data?.state !== "completed" && (
          <p className="text-muted-foreground text-sm">
            Preparing export… ({status.data?.state ?? "queued"})
          </p>
        )}
        {failure !== null && (
          <div className="grid justify-items-start gap-3">
            <p className="text-destructive text-sm">Export failed: {failure}</p>
            <Button variant="outline" onClick={() => create.reset()}>
              Try again
            </Button>
          </div>
        )}
        {status.data?.downloadUrl && (
          <Button asChild className="w-fit">
            <a href={status.data.downloadUrl} download>
              <HugeiconsIcon
                strokeWidth={2}
                icon={Download01Icon}
                className="size-4"
              />{" "}
              Download
            </a>
          </Button>
        )}
      </DialogContent>
    </Dialog>
  );
}
