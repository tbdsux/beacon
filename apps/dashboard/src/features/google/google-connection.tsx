import type { GoogleService } from "@beacon/shared";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Link, useRouteContext } from "@tanstack/react-router";
import { useEffect, type ReactNode } from "react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { Button, buttonVariants } from "@/components/ui/button";
import { errorMessage } from "@/lib/errors";
import { orpc } from "@/lib/orpc-client";

/** Only using a connection shows that Google refuses it, so its status is read again on an error. */
export function useGoogleStatusRefresh(error: unknown) {
  const queryClient = useQueryClient();

  useEffect(() => {
    if (error) {
      void queryClient.invalidateQueries({ queryKey: orpc.google.key() });
    }
  }, [error, queryClient]);
}

/** Shown instead of a Google feature until a superadmin has saved the OAuth client. */
export function GoogleNotConfigured() {
  const { user } = useRouteContext({ from: "/_authed" });

  return user.role === "superadmin" ? (
    <div className="grid justify-items-start gap-3">
      <p className="text-muted-foreground text-sm">
        Beacon connects to Google with an OAuth client of your own. Add it once
        for the whole instance.
      </p>
      <Link
        to="/settings/general/google"
        className={buttonVariants({ variant: "outline" })}
      >
        Set up Google
      </Link>
    </div>
  ) : (
    <p className="text-muted-foreground text-sm">
      Google is not set up on this Beacon. Ask a superadmin to add an OAuth
      client under Settings → Google.
    </p>
  );
}

/** Leaves for Google's consent page; its callback comes back to this website's settings. */
export function GoogleConnectButton({
  websiteId,
  service,
  children,
}: {
  websiteId: string;
  service: GoogleService;
  children: ReactNode;
}) {
  const connect = useMutation(
    orpc.google.connect.mutationOptions({
      onSuccess: ({ url }) => window.location.assign(url),
      onError: (e) => toast.error(errorMessage(e)),
    }),
  );

  return (
    <Button
      type="button"
      // Stays disabled after success too, while the browser is on its way to Google.
      disabled={connect.isPending || connect.isSuccess}
      onClick={() => connect.mutate({ websiteId, service })}
    >
      {children}
    </Button>
  );
}

export function GoogleDisconnectButton({
  websiteId,
  service,
}: {
  websiteId: string;
  service: GoogleService;
}) {
  const queryClient = useQueryClient();
  const disconnect = useMutation(
    orpc.google.disconnect.mutationOptions({
      onSuccess: async ({ revoked }) => {
        await queryClient.invalidateQueries({ queryKey: orpc.google.key() });

        if (revoked) {
          toast.success("Disconnected from Google");
        } else {
          toast.warning(
            "Disconnected here, but Google did not answer. Remove Beacon's access at myaccount.google.com/connections.",
          );
        }
      },
      onError: (e) => toast.error(errorMessage(e)),
    }),
  );

  return (
    <ConfirmDialog
      trigger={
        <Button type="button" variant="outline">
          Disconnect Google
        </Button>
      }
      title="Disconnect Google?"
      description="Beacon gives up its access at Google and deletes its token. Google does this for the whole account, so other websites connected with the same Google account have to connect again. Data already in Beacon stays."
      action="Disconnect"
      onConfirm={() => disconnect.mutateAsync({ websiteId, service })}
    />
  );
}
