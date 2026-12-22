import {
  Delete02Icon,
  GlobalIcon,
  Mail01Icon,
  PencilEdit02Icon,
  UserAdd01Icon,
} from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute, redirect } from "@tanstack/react-router";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { PageHeader } from "@/components/layout/page-header";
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
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { ApiKeysTable } from "@/features/settings/api-keys/api-keys-table";
import { InviteDialog } from "@/features/settings/users/invite-dialog";
import { InvitesCard } from "@/features/settings/users/invites-card";
import { UserDialog } from "@/features/settings/users/user-dialog";
import { WebsiteAccessDialog } from "@/features/settings/users/website-access-dialog";
import { errorMessage } from "@/lib/errors";
import { orpc } from "@/lib/orpc-client";

export const Route = createFileRoute("/_authed/settings/users")({
  beforeLoad: ({ context }) => {
    if (context.user.role === "viewer") {
      throw redirect({ to: "/" });
    }
  },
  head: () => ({ meta: [{ title: "Users · Beacon" }] }),
  component: UsersPage,
});

function UsersPage() {
  const { user: me } = Route.useRouteContext();
  const queryClient = useQueryClient();
  const users = useQuery(orpc.users.list.queryOptions());
  const remove = useMutation(
    orpc.users.delete.mutationOptions({
      onSuccess: () =>
        Promise.all([
          queryClient.invalidateQueries({ queryKey: orpc.users.key() }),
          queryClient.invalidateQueries({ queryKey: orpc.websites.key() }),
          queryClient.invalidateQueries({ queryKey: orpc.apiKeys.key() }),
          queryClient.invalidateQueries({ queryKey: orpc.invites.key() }),
        ]),
      onError: (e) => toast.error(errorMessage(e)),
    }),
  );
  const keys = useQuery(orpc.apiKeys.listAll.queryOptions());
  const revokeKey = useMutation(
    orpc.apiKeys.revokeAny.mutationOptions({
      onSuccess: () =>
        queryClient.invalidateQueries({ queryKey: orpc.apiKeys.key() }),
      onError: (e) => toast.error(errorMessage(e)),
    }),
  );
  const isSuperadmin = me.role === "superadmin";

  return (
    <>
      <PageHeader
        title="Users"
        description="Accounts on this instance and the websites each one can see."
        actions={
          <>
            <UserDialog
              canGrantSuperadmin={isSuperadmin}
              trigger={
                <Button variant="outline">
                  <HugeiconsIcon
                    strokeWidth={2}
                    icon={UserAdd01Icon}
                    className="size-4"
                  />{" "}
                  Add user
                </Button>
              }
            />
            <InviteDialog
              canGrantSuperadmin={isSuperadmin}
              trigger={
                <Button>
                  <HugeiconsIcon
                    strokeWidth={2}
                    icon={Mail01Icon}
                    className="size-4"
                  />{" "}
                  Invite user
                </Button>
              }
            />
          </>
        }
      />
      <div className="grid gap-6">
        <Card>
          <CardContent>
            {users.isPending && <Skeleton className="h-32" />}
            {users.isError && <QueryError error={users.error} />}
            {users.data && (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Name</TableHead>
                    <TableHead>Role</TableHead>
                    <TableHead className="hidden md:table-cell">
                      Websites
                    </TableHead>
                    <TableHead />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {users.data.map((u) => {
                    // Admins edit viewers; anyone can rename themselves.
                    const editable =
                      isSuperadmin || u.role === "viewer" || u.id === me.id;

                    return (
                      <TableRow key={u.id}>
                        <TableCell>
                          <p className="font-medium">
                            {u.name}{" "}
                            {u.id === me.id && (
                              <span className="text-muted-foreground">
                                (you)
                              </span>
                            )}
                          </p>
                          <p className="text-muted-foreground text-xs">
                            {u.email}
                          </p>
                        </TableCell>
                        <TableCell>
                          <div className="flex items-center gap-1">
                            <Badge
                              variant={
                                u.role === "viewer" ? "outline" : "secondary"
                              }
                            >
                              {u.role}
                            </Badge>
                            {u.totpEnabled && (
                              <Badge variant="outline">2FA</Badge>
                            )}
                          </div>
                        </TableCell>
                        <TableCell className="hidden md:table-cell">
                          {u.role === "superadmin"
                            ? "All"
                            : u.memberships.length}
                        </TableCell>
                        <TableCell>
                          <div className="flex justify-end gap-1">
                            {u.role !== "superadmin" && (
                              <WebsiteAccessDialog
                                user={u}
                                trigger={
                                  <Button
                                    variant="ghost"
                                    size="icon"
                                    aria-label="Website access"
                                    title="Website access"
                                  >
                                    <HugeiconsIcon
                                      strokeWidth={2}
                                      icon={GlobalIcon}
                                      className="size-4"
                                    />
                                  </Button>
                                }
                              />
                            )}
                            {editable && (
                              <UserDialog
                                user={u}
                                canGrantSuperadmin={isSuperadmin}
                                trigger={
                                  <Button
                                    variant="ghost"
                                    size="icon"
                                    aria-label="Edit"
                                    title="Edit"
                                  >
                                    <HugeiconsIcon
                                      strokeWidth={2}
                                      icon={PencilEdit02Icon}
                                      className="size-4"
                                    />
                                  </Button>
                                }
                              />
                            )}
                            {isSuperadmin && u.id !== me.id && (
                              <ConfirmDialog
                                trigger={
                                  <Button
                                    variant="ghost"
                                    size="icon"
                                    aria-label="Delete"
                                    title="Delete"
                                  >
                                    <HugeiconsIcon
                                      strokeWidth={2}
                                      icon={Delete02Icon}
                                      className="size-4"
                                    />
                                  </Button>
                                }
                                title={`Delete ${u.email}?`}
                                description="Websites they own move to you, and invites they sent stop working. This cannot be undone."
                                action="Delete user"
                                onConfirm={() =>
                                  remove.mutateAsync({ id: u.id })
                                }
                              />
                            )}
                          </div>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>
        <InvitesCard me={me} />
        <Card>
          <CardHeader>
            <CardTitle>API keys</CardTitle>
            <CardDescription>
              Every user&apos;s keys. Revoking one stops it working immediately.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <ApiKeysTable
              keys={keys.data}
              error={keys.error}
              canRevoke={(k) => isSuperadmin || k.user.role !== "superadmin"}
              onRevoke={(k) => revokeKey.mutateAsync({ id: k.id })}
            />
          </CardContent>
        </Card>
      </div>
    </>
  );
}
