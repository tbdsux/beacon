import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "@tanstack/react-router";
import { toast } from "sonner";
import { useAppForm } from "@/components/form/use-app-form";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { authStateQuery } from "@/features/auth/auth-state-query";
import { errorMessage } from "@/lib/errors";
import { client, orpc } from "@/lib/orpc-client";
import {
  settingsInputSchema,
  type SettingsInput,
} from "@/lib/schemas/settings";

export type GeneralSection = "general" | "tracking" | "privacy";

const SECTION_FIELDS = {
  general: ["instanceName"],
  tracking: ["trackerScriptName", "ingestEventPath", "acceptPreviousPaths"],
  privacy: ["saltRotationMode", "dataRetentionDays"],
} as const;

/** Vercel-style footer bar flush with the card's bottom edge; pair with `pb-0` on the Card. */
export const SETTINGS_CARD_FOOTER =
  "bg-muted/50 flex-wrap justify-end gap-2 rounded-b-xl border-t py-4 [.border-t]:pt-4";

interface Props {
  /** Which card to show; the other fields are re-read and submitted as currently saved. */
  section: GeneralSection;
  settings: Omit<SettingsInput, "dataRetentionDays"> & {
    dataRetentionDays: number;
    previousTrackerScriptName: string | null;
    previousIngestEventPath: string | null;
  };
}

export function GeneralSettingsForm({ section, settings }: Props) {
  const queryClient = useQueryClient();
  const router = useRouter();
  const form = useAppForm({
    defaultValues: {
      instanceName: settings.instanceName,
      trackerScriptName: settings.trackerScriptName,
      ingestEventPath: settings.ingestEventPath,
      acceptPreviousPaths: settings.acceptPreviousPaths,
      saltRotationMode: settings.saltRotationMode,
      dataRetentionDays: String(settings.dataRetentionDays) as string | number,
    },
    validators: { onSubmit: settingsInputSchema },
    onSubmit: async ({ value }) => {
      try {
        // Start from what is saved now, not from page load, so edits made meanwhile in other
        // sections (or by another admin) are not reverted.
        const saved = await queryClient.fetchQuery({
          ...orpc.settings.get.queryOptions(),
          staleTime: 0,
        });

        await client.settings.update({
          ...saved,
          ...Object.fromEntries(
            SECTION_FIELDS[section].map((key) => [key, value[key]]),
          ),
        });
        await Promise.all([
          queryClient.invalidateQueries({ queryKey: orpc.settings.key() }),
          queryClient.invalidateQueries({ queryKey: orpc.websites.key() }),
          queryClient.invalidateQueries({ queryKey: authStateQuery.queryKey }),
        ]);
        // The sidebar reads the instance name from the route context.
        await router.invalidate();
        toast.success("Settings saved");
      } catch (error) {
        toast.error(errorMessage(error));
      }
    },
  });
  const aliases = [
    settings.previousTrackerScriptName,
    settings.previousIngestEventPath,
  ].filter(Boolean);

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        void form.handleSubmit();
      }}
    >
      <Card className="pb-0">
        {section === "general" && (
          <>
            <CardHeader>
              <CardTitle>Instance</CardTitle>
            </CardHeader>
            <CardContent className="grid gap-4">
              <form.AppField name="instanceName">
                {(f) => <f.TextField label="Instance name" />}
              </form.AppField>
            </CardContent>
          </>
        )}
        {section === "tracking" && (
          <>
            <CardHeader>
              <CardTitle>Tracking endpoints</CardTitle>
              <CardDescription>
                Rename the script or event path if an ad blocker starts listing
                them. Changes apply to ingest within seconds; update the snippet
                on your sites afterwards.
              </CardDescription>
            </CardHeader>
            <CardContent className="grid gap-4 sm:grid-cols-2">
              <form.AppField name="trackerScriptName">
                {(f) => (
                  <f.TextField label="Script file name" placeholder="s.js" />
                )}
              </form.AppField>
              <form.AppField name="ingestEventPath">
                {(f) => <f.TextField label="Event path" placeholder="e" />}
              </form.AppField>
              <div className="sm:col-span-2">
                <form.AppField name="acceptPreviousPaths">
                  {(f) => (
                    <f.SwitchField
                      label="Keep accepting the previous names"
                      description={
                        aliases.length > 0
                          ? `Currently aliased: ${aliases.join(", ")}. Turn off once every site uses the new snippet.`
                          : "Old snippets keep working after a rename until you turn this off."
                      }
                    />
                  )}
                </form.AppField>
              </div>
            </CardContent>
          </>
        )}
        {section === "privacy" && (
          <>
            <CardHeader>
              <CardTitle>Privacy & retention</CardTitle>
            </CardHeader>
            <CardContent className="grid gap-4">
              <form.AppField name="saltRotationMode">
                {(f) => (
                  <f.SelectField
                    label="Visitor ID rotation"
                    options={[
                      {
                        value: "monthly",
                        label: "Monthly (unique visitors per month)",
                      },
                      {
                        value: "daily",
                        label:
                          "Daily (stricter, counts returning visitors daily)",
                      },
                    ]}
                  />
                )}
              </form.AppField>
              <form.AppField name="dataRetentionDays">
                {(f) => (
                  <f.TextField
                    label="Delete raw events after (days, 0 = never)"
                    type="number"
                    min={0}
                    max={3650}
                  />
                )}
              </form.AppField>
            </CardContent>
          </>
        )}
        <CardFooter className={SETTINGS_CARD_FOOTER}>
          <form.AppForm>
            <form.SubmitButton>Save</form.SubmitButton>
          </form.AppForm>
        </CardFooter>
      </Card>
    </form>
  );
}
