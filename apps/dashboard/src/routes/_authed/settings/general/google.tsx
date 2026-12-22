import { useQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { QueryError } from "@/components/query-error";
import { Skeleton } from "@/components/ui/skeleton";
import { GoogleSettingsForm } from "@/features/settings/general/google-settings-form";
import { orpc } from "@/lib/orpc-client";

export const Route = createFileRoute("/_authed/settings/general/google")({
  head: () => ({ meta: [{ title: "Google · Beacon" }] }),
  component: Page,
});

function Page() {
  const { data, error } = useQuery(orpc.settings.get.queryOptions());

  return data ? (
    <GoogleSettingsForm settings={data} />
  ) : error ? (
    <QueryError error={error} />
  ) : (
    <Skeleton className="h-64" />
  );
}
