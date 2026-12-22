import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { useAppForm } from "@/components/form/use-app-form";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { SETTINGS_CARD_FOOTER } from "@/features/settings/general/general-settings-form";
import { errorMessage } from "@/lib/errors";
import { client, orpc } from "@/lib/orpc-client";
import { websiteInputSchema, type WebsiteInput } from "@/lib/schemas/websites";
import {
  WebsiteFormFields,
  type WebsiteFieldSection,
} from "./website-form-fields";

interface EditableWebsite extends WebsiteInput {
  id: string;
}

const SECTIONS: Record<
  WebsiteFieldSection,
  { title: string; description?: string; fields: (keyof WebsiteInput)[] }
> = {
  general: { title: "General", fields: ["name", "domain", "timezone"] },
  tracking: {
    title: "Tracking",
    fields: [
      "isActive",
      "trackOutbound",
      "trackDownloads",
      "trackWebVitals",
      "trackNotFound",
      "trackForms",
      "trackErrors",
    ],
  },
  filtering: {
    title: "Privacy & filtering",
    description:
      "Events that match these rules are dropped before they are stored.",
    fields: [
      "respectDnt",
      "excludeDatacenters",
      "allowedHostnames",
      "excludedPaths",
      "excludedIps",
    ],
  },
};

export function WebsiteSettingsPanel({
  website,
}: {
  website: EditableWebsite;
}) {
  const queryClient = useQueryClient();
  const navigate = useNavigate();

  const remove = useMutation(
    orpc.websites.delete.mutationOptions({
      onSuccess: async () => {
        await navigate({ to: "/" });
        // Alerts, API keys, memberships and analytics may all point at the deleted site.
        await queryClient.invalidateQueries();
        toast.success(
          "Website deleted. Its analytics are being removed in the background.",
        );
      },
      onError: (e) => toast.error(errorMessage(e)),
    }),
  );

  return (
    <div className="grid gap-6">
      {(["general", "tracking", "filtering"] as const).map((section) => (
        <WebsiteSettingsCard
          key={section}
          section={section}
          website={website}
        />
      ))}
      <Card className="border-destructive/40">
        <CardHeader>
          <CardTitle>Delete website</CardTitle>
          <CardDescription>
            Removes the website and permanently deletes all of its analytics.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <ConfirmDialog
            trigger={<Button variant="destructive">Delete website</Button>}
            title={`Delete ${website.name}?`}
            description={`All pageviews, events, Web Vitals, JavaScript errors, imported history and search keywords for ${website.domain} will be permanently deleted. If it is connected to Google, other websites connected with the same Google account have to connect again. This cannot be undone.`}
            action="Delete permanently"
            onConfirm={() => remove.mutateAsync({ websiteId: website.id })}
          />
        </CardContent>
      </Card>
    </div>
  );
}

/** One category of the website's settings; the other fields are re-read and submitted as currently saved. */
function WebsiteSettingsCard({
  section,
  website,
}: {
  section: WebsiteFieldSection;
  website: EditableWebsite;
}) {
  const queryClient = useQueryClient();
  const { title, description, fields } = SECTIONS[section];
  const form = useAppForm({
    defaultValues: {
      name: website.name,
      domain: website.domain,
      timezone: website.timezone,
      allowedHostnames: website.allowedHostnames,
      excludedPaths: website.excludedPaths,
      excludedIps: website.excludedIps,
      trackOutbound: website.trackOutbound,
      trackDownloads: website.trackDownloads,
      trackWebVitals: website.trackWebVitals,
      trackNotFound: website.trackNotFound,
      trackForms: website.trackForms,
      trackErrors: website.trackErrors,
      respectDnt: website.respectDnt,
      excludeDatacenters: website.excludeDatacenters,
      isActive: website.isActive,
    },
    validators: { onSubmit: websiteInputSchema },
    onSubmit: async ({ value }) => {
      try {
        // Start from what is saved now, not from page load, so a card saved meanwhile is not reverted.
        const saved = await queryClient.fetchQuery({
          ...orpc.websites.get.queryOptions({
            input: { websiteId: website.id },
          }),
          staleTime: 0,
        });

        await client.websites.update({
          ...saved,
          ...Object.fromEntries(fields.map((key) => [key, value[key]])),
          id: website.id,
        });
        await queryClient.invalidateQueries({ queryKey: orpc.websites.key() });
        toast.success("Website saved");
      } catch (error) {
        toast.error(errorMessage(error));
      }
    },
  });

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        void form.handleSubmit();
      }}
    >
      <Card className="pb-0">
        <CardHeader>
          <CardTitle>{title}</CardTitle>
          {description && <CardDescription>{description}</CardDescription>}
        </CardHeader>
        <CardContent className="grid gap-4">
          {section === "tracking" && (
            <form.AppField name="isActive">
              {(f) => (
                <f.SwitchField
                  label="Collect data"
                  description="Paused websites reject new events."
                />
              )}
            </form.AppField>
          )}
          <WebsiteFormFields form={form} sections={[section]} />
        </CardContent>
        <CardFooter className={SETTINGS_CARD_FOOTER}>
          <form.AppForm>
            <form.SubmitButton>Save</form.SubmitButton>
          </form.AppForm>
        </CardFooter>
      </Card>
    </form>
  );
}
