import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/confirm-dialog";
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
  GoogleConnectButton,
  GoogleDisconnectButton,
  GoogleNotConfigured,
} from "@/features/google/google-connection";
import { errorMessage } from "@/lib/errors";
import { orpc } from "@/lib/orpc-client";
import { PropertyForm } from "./property-form";
import { SyncStatus } from "./sync-status";
import { useSearchConsole } from "./use-search-console";

/** Connects a website to Search Console and picks the property to read. */
export function SearchConsoleCard({ websiteId }: { websiteId: string }) {
  const { google, link, error } = useSearchConsole(websiteId);

  return (
    <Card>
      <CardHeader>
        <CardTitle>Google Search Console</CardTitle>
        <CardDescription>
          Shows the searches that brought people here in the Search tab. Beacon
          reads them once a day.
        </CardDescription>
      </CardHeader>
      <CardContent className="grid gap-4">
        {error ? (
          <QueryError error={error} />
        ) : !google || link === undefined ? (
          <Skeleton className="h-24" />
        ) : !google.configured ? (
          <GoogleNotConfigured />
        ) : (
          <>
            {link && (
              <SyncStatus
                websiteId={websiteId}
                link={link}
                canSync={google.searchConsole === "connected"}
              />
            )}
            {google.searchConsole === "connected" ? (
              <PropertyForm
                key={link?.siteUrl}
                websiteId={websiteId}
                linked={link?.siteUrl ?? null}
              />
            ) : (
              <div className="grid justify-items-start gap-3">
                <p className="text-muted-foreground text-sm">
                  {google.searchConsole === "reconnect"
                    ? "Beacon's access to Search Console was revoked or has expired. New days are missing until you connect again."
                    : "Beacon asks Google for read-only access to Search Console and uses it for this website only."}
                </p>
                <GoogleConnectButton
                  websiteId={websiteId}
                  service="search_console"
                >
                  {google.searchConsole === "reconnect"
                    ? "Reconnect Search Console"
                    : "Connect Search Console"}
                </GoogleConnectButton>
              </div>
            )}
            <div className="flex flex-wrap gap-2 empty:hidden">
              {google.searchConsole !== "none" && (
                <GoogleDisconnectButton
                  websiteId={websiteId}
                  service="search_console"
                />
              )}
              {link && <RemovePropertyButton websiteId={websiteId} />}
            </div>
          </>
        )}
      </CardContent>
    </Card>
  );
}

function RemovePropertyButton({ websiteId }: { websiteId: string }) {
  const queryClient = useQueryClient();
  const unlink = useMutation(
    orpc.searchConsole.unlink.mutationOptions({
      onSuccess: async () => {
        await queryClient.invalidateQueries({
          queryKey: orpc.searchConsole.key(),
        });
        toast.success("Property removed");
      },
      onError: (e) => toast.error(errorMessage(e)),
    }),
  );

  return (
    <ConfirmDialog
      trigger={<Button variant="outline">Remove property</Button>}
      title="Remove this property?"
      description="Beacon stops reading it and deletes the keywords stored so far. Nothing changes in Search Console, but Google only keeps 16 months, so older days can't be read again."
      action="Remove property"
      onConfirm={() => unlink.mutateAsync({ websiteId })}
    />
  );
}
