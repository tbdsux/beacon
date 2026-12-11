import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ReactElement } from "react";
import { toast } from "sonner";
import { QueryError } from "@/components/query-error";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { errorMessage } from "@/lib/errors";
import { orpc } from "@/lib/orpc-client";

interface Props {
  user: {
    id: string;
    name: string;
    memberships: { websiteId: string; role: "admin" | "viewer" }[];
  };
  trigger: ReactElement;
}

/** Per-site roles for one user, limited to websites the current user can manage. */
const ROLE_LABELS = { none: "No access", viewer: "Viewer", admin: "Admin" };

export function WebsiteAccessDialog({ user, trigger }: Props) {
  const queryClient = useQueryClient();
  const websites = useQuery(orpc.websites.list.queryOptions());
  const setRole = useMutation(
    orpc.users.setWebsiteRole.mutationOptions({
      onSuccess: () =>
        queryClient.invalidateQueries({ queryKey: orpc.users.key() }),
      onError: (e) => toast.error(errorMessage(e)),
    }),
  );
  const roleOf = (websiteId: string) =>
    user.memberships.find((m) => m.websiteId === websiteId)?.role ?? "none";
  const manageable = (websites.data ?? []).filter(
    (w) => w.canManage && w.ownerId !== user.id,
  );

  return (
    <Dialog>
      <DialogTrigger render={trigger} />
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Website access for {user.name}</DialogTitle>
          <DialogDescription>
            Viewers see analytics; site admins can also edit settings, funnels
            and alerts.
          </DialogDescription>
        </DialogHeader>
        {websites.isPending && <Skeleton className="h-24" />}
        {websites.isError && <QueryError error={websites.error} />}
        {websites.isSuccess && manageable.length === 0 && (
          <p className="text-muted-foreground text-sm">
            No websites you can share.
          </p>
        )}
        <div className="grid gap-3">
          {manageable.map((w) => (
            <div key={w.id} className="flex items-center justify-between gap-4">
              <div className="min-w-0">
                <p className="truncate text-sm font-medium">{w.name}</p>
                <p className="text-muted-foreground truncate font-mono text-xs">
                  {w.domain}
                </p>
              </div>
              <Select
                disabled={setRole.isPending}
                value={roleOf(w.id)}
                items={ROLE_LABELS}
                onValueChange={(v) =>
                  setRole.mutate({
                    userId: user.id,
                    websiteId: w.id,
                    role: v === "none" ? null : (v as "admin" | "viewer"),
                  })
                }
              >
                <SelectTrigger
                  className="w-32"
                  aria-label={`Access to ${w.name}`}
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {Object.entries(ROLE_LABELS).map(([value, label]) => (
                    <SelectItem key={value} value={value}>
                      {label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          ))}
        </div>
      </DialogContent>
    </Dialog>
  );
}
