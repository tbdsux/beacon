import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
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
import { errorMessage } from "@/lib/errors";
import { orpc } from "@/lib/orpc-client";

export function SessionsCard() {
  const queryClient = useQueryClient();
  const sessions = useQuery(orpc.auth.listSessions.queryOptions());
  const revoke = useMutation(
    orpc.auth.revokeSession.mutationOptions({
      onSuccess: () =>
        queryClient.invalidateQueries({
          queryKey: orpc.auth.listSessions.key(),
        }),
      onError: (e) => toast.error(errorMessage(e)),
    }),
  );

  return (
    <Card>
      <CardHeader>
        <CardTitle>Active sessions</CardTitle>
        <CardDescription>
          Devices currently signed in to your account.
        </CardDescription>
      </CardHeader>
      <CardContent>
        {!sessions.data ? (
          sessions.isError ? (
            <QueryError error={sessions.error} />
          ) : (
            <Skeleton className="h-24" />
          )
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Device</TableHead>
                <TableHead>IP</TableHead>
                <TableHead>Last active</TableHead>
                <TableHead className="w-24" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {sessions.data?.map((s) => (
                <TableRow key={s.id}>
                  <TableCell
                    className="max-w-xs truncate"
                    title={s.userAgent ?? ""}
                  >
                    {s.userAgent ?? "Unknown"}
                  </TableCell>
                  <TableCell className="font-mono text-xs">
                    {s.ipAddress}
                  </TableCell>
                  <TableCell>
                    {new Date(s.lastSeenAt).toLocaleString()}
                  </TableCell>
                  <TableCell className="text-right">
                    {s.current ? (
                      <Badge variant="secondary">This device</Badge>
                    ) : (
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={revoke.isPending}
                        onClick={() => revoke.mutate({ id: s.id })}
                      >
                        Revoke
                      </Button>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </CardContent>
    </Card>
  );
}
