import { useQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { QueryError } from "@/components/query-error";
import { Skeleton } from "@/components/ui/skeleton";
import { EmailSettingsForm } from "@/features/settings/general/email-settings-form";
import { orpc } from "@/lib/orpc-client";

export const Route = createFileRoute("/_authed/settings/general/email")({
  head: () => ({ meta: [{ title: "Email · Beacon" }] }),
  component: Page,
});

function Page() {
  const { data, error } = useQuery(orpc.settings.get.queryOptions());

  return data ? (
    <EmailSettingsForm settings={data} />
  ) : error ? (
    <QueryError error={error} />
  ) : (
    <Skeleton className="h-64" />
  );
}
