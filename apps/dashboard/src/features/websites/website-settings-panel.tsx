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
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { errorMessage } from "@/lib/errors";
import { client, orpc } from "@/lib/orpc-client";
import { websiteInputSchema, type WebsiteInput } from "@/lib/schemas/websites";
import { WebsiteFormFields } from "./website-form-fields";

interface EditableWebsite extends WebsiteInput {
  id: string;
}

export function WebsiteSettingsPanel({
  website,
}: {
  website: EditableWebsite;
}) {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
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
      respectDnt: website.respectDnt,
      isActive: website.isActive,
    },
    validators: { onSubmit: websiteInputSchema },
    onSubmit: async ({ value }) => {
      try {
        await client.websites.update({ id: website.id, ...value });
        await queryClient.invalidateQueries({ queryKey: orpc.websites.key() });
        toast.success("Website saved");
      } catch (error) {
        toast.error(errorMessage(error));
      }
    },
  });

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
      <Card>
        <CardHeader>
          <CardTitle>Website settings</CardTitle>
        </CardHeader>
        <CardContent>
          <form
            className="grid max-w-xl gap-4"
            onSubmit={(e) => {
              e.preventDefault();
              void form.handleSubmit();
            }}
          >
            <WebsiteFormFields form={form} advanced />
            <form.AppField name="isActive">
              {(f) => (
                <f.SwitchField
                  label="Collect data"
                  description="Paused websites reject new events."
                />
              )}
            </form.AppField>
            <form.AppForm>
              <form.SubmitButton className="w-fit">
                Save changes
              </form.SubmitButton>
            </form.AppForm>
          </form>
        </CardContent>
      </Card>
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
            description={`All pageviews, events and Web Vitals for ${website.domain} will be permanently deleted. This cannot be undone.`}
            action="Delete permanently"
            onConfirm={() => remove.mutateAsync({ websiteId: website.id })}
          />
        </CardContent>
      </Card>
    </div>
  );
}
