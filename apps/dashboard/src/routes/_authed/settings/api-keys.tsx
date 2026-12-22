import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { toast } from "sonner";
import { PageHeader } from "@/components/layout/page-header";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { ApiKeysTable } from "@/features/settings/api-keys/api-keys-table";
import { CreateApiKeyDialog } from "@/features/settings/api-keys/create-api-key-dialog";
import { McpSetup } from "@/features/settings/api-keys/mcp-setup";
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
        description="Authenticate server-side events, deploy annotations, the stats API and AI agents."
        actions={<CreateApiKeyDialog />}
      />
      <div className="grid gap-6">
        <Card>
          <CardContent>
            <ApiKeysTable
              keys={keys.data}
              error={keys.error}
              onRevoke={(k) => revoke.mutateAsync({ id: k.id })}
            />
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Connect an AI agent</CardTitle>
            <CardDescription>
              Let an assistant answer questions such as &ldquo;why did traffic
              drop on Tuesday?&rdquo; over MCP. It needs a key with the{" "}
              <code className="font-mono">read:stats</code> scope, reads only
              the websites that key covers, and can&apos;t change anything.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <McpSetup />
          </CardContent>
        </Card>
      </div>
    </>
  );
}
