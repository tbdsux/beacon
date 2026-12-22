import { Delete02Icon, Link04Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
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
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { errorMessage } from "@/lib/errors";
import { orpc } from "@/lib/orpc-client";
import { InviteLink } from "./invite-link";

/** Hidden while nothing is pending. */
export function InvitesCard({
  me,
}: {
  me: { id: string; role: "superadmin" | "admin" | "viewer" };
}) {
  const queryClient = useQueryClient();
  const invites = useQuery(orpc.invites.list.queryOptions());
  const refresh = () =>
    queryClient.invalidateQueries({ queryKey: orpc.invites.key() });
  const renew = useMutation(
    orpc.invites.renew.mutationOptions({
      onSuccess: refresh,
      onError: (e) => toast.error(errorMessage(e)),
    }),
  );
  const revoke = useMutation(
    orpc.invites.revoke.mutationOptions({
      onSuccess: refresh,
      onError: (e) => toast.error(errorMessage(e)),
    }),
  );

  if (!invites.data?.length && !invites.isError && !renew.data) {
    return null;
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Pending invites</CardTitle>
        <CardDescription>
          Each link works once. A new link replaces the old one, and is emailed
          again if the invite has an address.
        </CardDescription>
      </CardHeader>
      <CardContent>
        {invites.isError && <QueryError error={invites.error} />}
        {invites.data && (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>For</TableHead>
                <TableHead>Role</TableHead>
                <TableHead className="hidden md:table-cell">Websites</TableHead>
                <TableHead className="hidden md:table-cell">Expires</TableHead>
                <TableHead />
              </TableRow>
            </TableHeader>
            <TableBody>
              {invites.data.map((invite) => (
                <TableRow key={invite.id}>
                  <TableCell>
                    <p className="font-medium">
                      {invite.email ?? "Anyone with the link"}
                    </p>
                    <p className="text-muted-foreground text-xs">
                      Invited by {invite.inviter.name}
                    </p>
                  </TableCell>
                  <TableCell>
                    <Badge
                      variant={
                        invite.role === "viewer" ? "outline" : "secondary"
                      }
                    >
                      {invite.role}
                    </Badge>
                  </TableCell>
                  <TableCell className="hidden md:table-cell">
                    {invite.role === "superadmin"
                      ? "All"
                      : invite.websites.length}
                  </TableCell>
                  <TableCell className="hidden md:table-cell">
                    {new Date(invite.expiresAt).toLocaleDateString()}
                  </TableCell>
                  <TableCell>
                    {(me.role === "superadmin" ||
                      invite.inviter.id === me.id) && (
                      <div className="flex justify-end gap-1">
                        <Button
                          variant="ghost"
                          size="icon"
                          aria-label="New link"
                          title="New link"
                          disabled={renew.isPending}
                          onClick={() => renew.mutate({ id: invite.id })}
                        >
                          <HugeiconsIcon
                            strokeWidth={2}
                            icon={Link04Icon}
                            className="size-4"
                          />
                        </Button>
                        <ConfirmDialog
                          trigger={
                            <Button
                              variant="ghost"
                              size="icon"
                              aria-label="Revoke"
                              title="Revoke"
                            >
                              <HugeiconsIcon
                                strokeWidth={2}
                                icon={Delete02Icon}
                                className="size-4"
                              />
                            </Button>
                          }
                          title={`Revoke the invite${invite.email ? ` for ${invite.email}` : ""}?`}
                          description="Its link stops working immediately."
                          action="Revoke invite"
                          onConfirm={() =>
                            revoke.mutateAsync({ id: invite.id })
                          }
                        />
                      </div>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
        <Dialog
          open={renew.data !== undefined}
          onOpenChange={(open) => !open && renew.reset()}
        >
          <DialogContent>
            <DialogHeader>
              <DialogTitle>New invite link</DialogTitle>
            </DialogHeader>
            {renew.data && <InviteLink invite={renew.data} />}
          </DialogContent>
        </Dialog>
      </CardContent>
    </Card>
  );
}
