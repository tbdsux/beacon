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
import { client, orpc, setShareToken } from "@/lib/orpc-client";

export const Route = createFileRoute("/share/$shareId")({
  validateSearch: analyticsSearchSchema.extend({
    /** For iframes: no page chrome, and any site may frame it (lib/frame-policy.ts). */
    embed: z.boolean().optional().catch(undefined),
    /** Read by themeScript before the page renders. */
    theme: z.enum(["light", "dark"]).optional().catch(undefined),
  }),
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
  const embed = search.embed ?? false;
  const input = { shareId, embed };
  const share = useQuery({
    queryKey: orpc.share.get.queryKey({ input }),
    queryFn: async () => {
      const result = await client.share.get(input);

      // Before the panels render and query.
      if (!result.locked) {
        setShareToken(result.token);
      }

      return result;
    },
    // Renews the access, or asks for the password again, on a page that stays open past its 7 days.
    refetchInterval: 3_600_000,
    refetchIntervalInBackground: true,
  });

  if (!share.data) {
    // A missing link reports "does not exist"; anything else shows its real error.
    return share.isError ? (
      <QueryError error={share.error} className="m-8 mx-auto max-w-md" />
    ) : (
      <Skeleton className="m-8 h-96" />
    );
  }

  if (share.data.locked) {
    return <UnlockForm input={input} name={share.data.name} />;
  }

  return (
    <main className={embed ? undefined : "mx-auto max-w-[110rem] p-4 md:p-8"}>
      <AnalyticsFilterProvider
        websiteId={share.data.websiteId}
        timeZone={share.data.timezone}
        search={search}
        shared
      >
        {!embed && (
          <PageHeader
            title={share.data.name}
            description={<span className="font-mono">{share.data.domain}</span>}
          />
        )}
        <div className="mb-4">
          <AnalyticsToolbar />
        </div>
        <div className="grid gap-6">
          <OverviewPanel canManage={false} />
          {share.data.trackWebVitals && <WebVitalsPanel enabled />}
        </div>
      </AnalyticsFilterProvider>
      {!embed && (
        <p className="text-muted-foreground mt-8 text-center text-xs">
          Powered by Beacon · privacy-friendly analytics
        </p>
      )}
    </main>
  );
}

function UnlockForm({
  input,
  name,
}: {
  input: { shareId: string; embed: boolean };
  name: string;
}) {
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
        const { token } = await client.share.unlock({
          ...input,
          password: value.password,
        });

        setShareToken(token);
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
