import { useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { toast } from "sonner";
import { z } from "zod";
import { useAppForm } from "@/components/form/use-app-form";
import { PageHeader } from "@/components/layout/page-header";
import { QueryError } from "@/components/query-error";
import { Skeleton } from "@/components/ui/skeleton";
import { AnalyticsFilterProvider } from "@/features/analytics/analytics-filter-context";
import { OverviewPanel } from "@/features/analytics/overview-panel";
import { analyticsSearchSchema } from "@/features/analytics/search-schema";
import { AnalyticsToolbar } from "@/features/analytics/toolbar";
import { WebVitalsPanel } from "@/features/analytics/web-vitals-panel";
import { AuthCard } from "@/features/auth/auth-card";
import { errorMessage } from "@/lib/errors";
import { client, orpc } from "@/lib/orpc-client";

export const Route = createFileRoute("/share/$shareId")({
  validateSearch: analyticsSearchSchema,
  head: () => ({
    meta: [
      { title: "Shared dashboard · Beacon" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: SharePage,
});

function SharePage() {
  const { shareId } = Route.useParams();
  const search = Route.useSearch();
  const share = useQuery(orpc.share.get.queryOptions({ input: { shareId } }));

  if (!share.data) {
    // A missing link reports "does not exist"; anything else shows its real error.
    return share.isError ? (
      <QueryError error={share.error} className="m-8 mx-auto max-w-md" />
    ) : (
      <Skeleton className="m-8 h-96" />
    );
  }

  if (share.data.locked) {
    return <UnlockForm shareId={shareId} name={share.data.name} />;
  }

  return (
    <main className="mx-auto max-w-[110rem] p-4 md:p-8">
      <AnalyticsFilterProvider
        websiteId={share.data.websiteId}
        timeZone={share.data.timezone}
        search={search}
        shared
      >
        <PageHeader
          title={share.data.name}
          description={<span className="font-mono">{share.data.domain}</span>}
        />
        <div className="mb-4">
          <AnalyticsToolbar />
        </div>
        <div className="grid gap-6">
          <OverviewPanel canManage={false} />
          {share.data.trackWebVitals && <WebVitalsPanel enabled />}
        </div>
      </AnalyticsFilterProvider>
      <p className="text-muted-foreground mt-8 text-center text-xs">
        Powered by Beacon · privacy-friendly analytics
      </p>
    </main>
  );
}

function UnlockForm({ shareId, name }: { shareId: string; name: string }) {
  const queryClient = useQueryClient();
  const form = useAppForm({
    defaultValues: { password: "" },
    validators: {
      onSubmit: z.object({
        password: z.string().min(1, "Password is required"),
      }),
    },
    onSubmit: async ({ value }) => {
      try {
        await client.share.unlock({ shareId, password: value.password });
        await queryClient.invalidateQueries({ queryKey: orpc.share.key() });
      } catch (error) {
        toast.error(errorMessage(error));
      }
    },
  });

  return (
    <AuthCard title={name} description="This dashboard is password protected.">
      <form
        className="grid gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          void form.handleSubmit();
        }}
      >
        <form.AppField name="password">
          {(f) => <f.PasswordField label="Password" />}
        </form.AppField>
        <form.AppForm>
          <form.SubmitButton className="w-full">
            View dashboard
          </form.SubmitButton>
        </form.AppForm>
      </form>
    </AuthCard>
  );
}
