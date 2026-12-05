import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { toast } from "sonner";
import { PageHeader } from "@/components/layout/page-header";
import { Card, CardContent } from "@/components/ui/card";
import { ApiKeysTable } from "@/features/settings/api-keys/api-keys-table";
import { CreateApiKeyDialog } from "@/features/settings/api-keys/create-api-key-dialog";
import { errorMessage } from "@/lib/errors";
import { orpc } from "@/lib/orpc-client";

export const Route = createFileRoute("/_authed/settings/api-keys")({
  head: () => ({ meta: [{ title: "API keys · Beacon" }] }),
  component: ApiKeysPage,
});

function ApiKeysPage() {
  const queryClient = useQueryClient();
  const keys = useQuery(orpc.apiKeys.list.queryOptions());
  const revoke = useMutation(
    orpc.apiKeys.revoke.mutationOptions({
      onSuccess: () =>
        queryClient.invalidateQueries({ queryKey: orpc.apiKeys.key() }),
      onError: (e) => toast.error(errorMessage(e)),
    }),
  );

  return (
    <>
      <PageHeader
        title="API keys"
        description="Authenticate server-side events, deploy annotations and the stats API."
        actions={<CreateApiKeyDialog />}
      />
      <Card>
        <CardContent>
          <ApiKeysTable
            keys={keys.data}
            error={keys.error}
            onRevoke={(k) => revoke.mutateAsync({ id: k.id })}
          />
        </CardContent>
      </Card>
    </>
  );
}
