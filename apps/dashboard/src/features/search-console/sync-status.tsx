import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Meter } from "@/components/ui/meter";
import { errorMessage } from "@/lib/errors";
import { orpc, type client } from "@/lib/orpc-client";
import { propertyLabel } from "./property-label";

type SearchLink = NonNullable<
  Awaited<ReturnType<typeof client.searchConsole.status>>
>;

/** What Beacon last read for a property, how far a running sync is, and what went wrong. */
export function SyncStatus({
  websiteId,
  link,
  canSync,
}: {
  websiteId: string;
  link: SearchLink;
  canSync: boolean;
}) {
  const queryClient = useQueryClient();
  const syncing = link.progress !== null;
  const sync = useMutation(
    orpc.searchConsole.sync.mutationOptions({
      onSuccess: () =>
        queryClient.invalidateQueries({ queryKey: orpc.searchConsole.key() }),
      onError: (e) => toast.error(errorMessage(e)),
    }),
  );

  // A sync stores the newest days first, so the keywords on screen fill up while it runs.
  useEffect(() => {
    void Promise.all([
      queryClient.invalidateQueries({
        queryKey: orpc.searchConsole.totals.key(),
      }),
      queryClient.invalidateQueries({
        queryKey: orpc.searchConsole.rows.key(),
      }),
    ]);
  }, [link.progress, queryClient]);

  // A sync that ended may have lost access.
  useEffect(() => {
    if (!syncing) {
      void queryClient.invalidateQueries({ queryKey: orpc.google.key() });
    }
  }, [syncing, queryClient]);

  return (
    <div className="grid gap-2 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-muted-foreground min-w-0">
          <span className="text-foreground font-medium wrap-anywhere">
            {propertyLabel(link.siteUrl)}
          </span>
          {link.lastSyncedAt &&
            `, last read ${link.lastSyncedAt.toLocaleString("en", { dateStyle: "medium", timeStyle: "short" })}`}
        </p>
        {canSync && !syncing && (
          <Button
            variant="outline"
            size="sm"
            disabled={sync.isPending}
            onClick={() => sync.mutate({ websiteId })}
          >
            Read now
          </Button>
        )}
      </div>
      {link.progress !== null && (
        <div className="grid gap-1.5">
          <Meter value={link.progress} aria-label="Search Console sync" />
          <p className="text-muted-foreground text-xs">
            {link.resumeAt
              ? `Google's quota is used up for now. Goes on at ${link.resumeAt.toLocaleTimeString("en", { timeStyle: "short" })}.`
              : `Reading from Google, ${link.progress}%`}
          </p>
        </div>
      )}
      {link.error && <p className="text-destructive">{link.error}</p>}
    </div>
  );
}
