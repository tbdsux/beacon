import { useQueryClient } from "@tanstack/react-query";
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
import { CopyBlock } from "@/features/websites/copy-block";
import { errorMessage } from "@/lib/errors";
import { client, orpc } from "@/lib/orpc-client";
import { googleSettingsInputSchema } from "@/lib/schemas/settings";
import { SETTINGS_CARD_FOOTER } from "./general-settings-form";

interface Props {
  settings: {
    googleClientId: string | null;
    googleClientSecretSet: boolean;
    googleRedirectUri: string;
  };
}

export function GoogleSettingsForm({ settings }: Props) {
  const queryClient = useQueryClient();
  const form = useAppForm({
    defaultValues: {
      googleClientId: settings.googleClientId ?? "",
      googleClientSecret: "",
    },
    validators: { onSubmit: googleSettingsInputSchema },
    onSubmit: async ({ value, formApi }) => {
      try {
        await client.settings.updateGoogle(value);
        formApi.setFieldValue("googleClientSecret", "");
        await Promise.all([
          queryClient.invalidateQueries({ queryKey: orpc.settings.key() }),
          queryClient.invalidateQueries({ queryKey: orpc.google.key() }),
        ]);
        toast.success(
          value.googleClientId ? "Google settings saved" : "Google turned off",
        );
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
          <CardTitle>Google</CardTitle>
          <CardDescription>
            Needed to import from Google Analytics 4 and to show Search Console
            keywords. Beacon only reads, and never uses Google to sign anyone
            in. Create an OAuth client of type &quot;Web application&quot; in
            the Google Cloud console; leave the client ID empty to turn Google
            off.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2">
          <div className="grid gap-2 sm:col-span-2">
            <p className="text-sm font-medium">Authorized redirect URI</p>
            <CopyBlock code={settings.googleRedirectUri} label="redirect URI" />
            <p className="text-muted-foreground text-xs">
              Add exactly this address to the OAuth client.
            </p>
          </div>
          <form.AppField name="googleClientId">
            {(f) => (
              <f.TextField
                label="Client ID"
                autoComplete="off"
                placeholder="123-abc.apps.googleusercontent.com"
              />
            )}
          </form.AppField>
          <form.AppField name="googleClientSecret">
            {(f) => (
              <f.PasswordField
                label="Client secret"
                autoComplete="new-password"
                placeholder={
                  settings.googleClientSecretSet
                    ? "Saved; leave empty to keep"
                    : ""
                }
              />
            )}
          </form.AppField>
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
