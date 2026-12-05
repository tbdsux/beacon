import { useQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { QueryError } from "@/components/query-error";
import { Skeleton } from "@/components/ui/skeleton";
import { GeneralSettingsForm } from "@/features/settings/general/general-settings-form";
import { orpc } from "@/lib/orpc-client";

export const Route = createFileRoute("/_authed/settings/general/privacy")({
  head: () => ({ meta: [{ title: "Privacy & retention · Beacon" }] }),
  component: Page,
});

function Page() {
  const { data, error } = useQuery(orpc.settings.get.queryOptions());

  return data ? (
    <GeneralSettingsForm section="privacy" settings={data} />
  ) : error ? (
    <QueryError error={error} />
  ) : (
    <Skeleton className="h-64" />
  );
}
