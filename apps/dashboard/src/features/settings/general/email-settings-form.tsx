import { Mail01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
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
import { errorMessage } from "@/lib/errors";
import { client, orpc } from "@/lib/orpc-client";
import {
  emailSettingsInputSchema,
  type EmailSettingsInput,
} from "@/lib/schemas/settings";
import { SETTINGS_CARD_FOOTER } from "./general-settings-form";

interface Props {
  settings: Omit<
    EmailSettingsInput,
    "smtpPassword" | "smtpHost" | "smtpUser" | "mailFrom"
  > & {
    smtpHost: string | null;
    smtpUser: string | null;
    mailFrom: string | null;
    smtpPasswordSet: boolean;
  };
}

export function EmailSettingsForm({ settings }: Props) {
  const queryClient = useQueryClient();
  const enabled = Boolean(settings.smtpHost && settings.mailFrom);
  const form = useAppForm({
    defaultValues: {
      smtpHost: settings.smtpHost ?? "",
      smtpPort: String(settings.smtpPort) as string | number,
      smtpSecurity: settings.smtpSecurity,
      smtpUser: settings.smtpUser ?? "",
      smtpPassword: "",
      mailFrom: settings.mailFrom ?? "",
    },
    validators: { onSubmit: emailSettingsInputSchema },
    onSubmit: async ({ value, formApi }) => {
      try {
        await client.settings.updateEmail(value);
        formApi.setFieldValue("smtpPassword", "");
        await Promise.all([
          queryClient.invalidateQueries({ queryKey: orpc.settings.key() }),
          queryClient.invalidateQueries({ queryKey: orpc.alerts.key() }),
        ]);
        toast.success(
          value.smtpHost ? "Email settings saved" : "Email turned off",
        );
      } catch (error) {
        toast.error(errorMessage(error));
      }
    },
  });
  const test = useMutation(
    orpc.settings.testEmail.mutationOptions({
      onSuccess: ({ sentTo }) => toast.success(`Test email sent to ${sentTo}`),
      onError: (e) => toast.error(errorMessage(e)),
    }),
  );
  const fillResend = () => {
    form.setFieldValue("smtpHost", "smtp.resend.com");
    form.setFieldValue("smtpPort", "465");
    form.setFieldValue("smtpSecurity", "tls");
    form.setFieldValue("smtpUser", "resend");
  };

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        void form.handleSubmit();
      }}
    >
      <Card className="pb-0">
        <CardHeader>
          <CardTitle>Email (SMTP)</CardTitle>
          <CardDescription>
            Needed for email digests and alerts; webhooks work without it. Any
            SMTP server works, including Resend (use your API key as the
            password). Leave the host empty to turn email off.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2">
          <form.AppField name="smtpHost">
            {(f) => (
              <f.TextField label="SMTP host" placeholder="smtp.example.com" />
            )}
          </form.AppField>
          <div className="grid grid-cols-2 gap-4">
            <form.AppField name="smtpPort">
              {(f) => (
                <f.TextField label="Port" type="number" min={1} max={65535} />
              )}
            </form.AppField>
            <form.AppField name="smtpSecurity">
              {(f) => (
                <f.SelectField
                  label="Security"
                  options={[
                    { value: "starttls", label: "STARTTLS (587)" },
                    { value: "tls", label: "TLS (465)" },
                    { value: "none", label: "None (local relay)" },
                  ]}
                />
              )}
            </form.AppField>
          </div>
          <form.AppField name="smtpUser">
            {(f) => <f.TextField label="Username" autoComplete="off" />}
          </form.AppField>
          <form.AppField name="smtpPassword">
            {(f) => (
              <f.PasswordField
                label="Password"
                autoComplete="new-password"
                placeholder={
                  settings.smtpPasswordSet ? "Saved; leave empty to keep" : ""
                }
              />
            )}
          </form.AppField>
          <div className="sm:col-span-2">
            <form.AppField name="mailFrom">
              {(f) => (
                <f.TextField
                  label="From"
                  placeholder="Beacon <alerts@example.com>"
                />
              )}
            </form.AppField>
          </div>
        </CardContent>
        <CardFooter className={SETTINGS_CARD_FOOTER}>
          <div className="mr-auto flex flex-wrap gap-2">
            <Button type="button" variant="outline" onClick={fillResend}>
              Fill in Resend
            </Button>
            <Button
              type="button"
              variant="outline"
              disabled={!enabled || test.isPending}
              title={enabled ? undefined : "Save an SMTP host and sender first"}
              onClick={() => test.mutate()}
            >
              <HugeiconsIcon
                strokeWidth={2}
                icon={Mail01Icon}
                className="size-4"
              />{" "}
              Send test email
            </Button>
          </div>
          <form.AppForm>
            <form.SubmitButton>Save</form.SubmitButton>
          </form.AppForm>
        </CardFooter>
      </Card>
    </form>
  );
}
