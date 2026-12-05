import { useMutation } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { useAppForm } from "@/components/form/use-app-form";
import { Badge } from "@/components/ui/badge";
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
import {
  passwordConfirmInputSchema,
  totpEnableInputSchema,
} from "@/lib/schemas/auth";

export function TwoFactorCard({
  enabled,
  onChanged,
}: {
  enabled: boolean;
  onChanged: () => void;
}) {
  const [backupCodes, setBackupCodes] = useState<string[] | null>(null);
  const setup = useMutation(
    orpc.auth.totpSetup.mutationOptions({
      onError: (e) => toast.error(errorMessage(e)),
    }),
  );
  const enableForm = useAppForm({
    defaultValues: { code: "", password: "" },
    validators: { onSubmit: totpEnableInputSchema },
    onSubmit: async ({ value, formApi }) => {
      try {
        const result = await client.auth.totpEnable(value);

        setBackupCodes(result.backupCodes);
        setup.reset();
        formApi.reset();
        onChanged();
      } catch (error) {
        toast.error(errorMessage(error));
      }
    },
  });
  const disableForm = useAppForm({
    defaultValues: { password: "" },
    validators: { onSubmit: passwordConfirmInputSchema },
    onSubmit: async ({ value, formApi }) => {
      try {
        await client.auth.totpDisable(value);
        // Disabling invalidates the backup codes too.
        setBackupCodes(null);
        formApi.reset();
        toast.success("Two-factor authentication disabled");
        onChanged();
      } catch (error) {
        toast.error(errorMessage(error));
      }
    },
  });

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          Two-factor authentication
          <Badge variant={enabled ? "default" : "secondary"}>
            {enabled ? "On" : "Off"}
          </Badge>
        </CardTitle>
        <CardDescription>
          Require a code from an authenticator app when signing in.
        </CardDescription>
      </CardHeader>
      <CardContent className="grid gap-4">
        {backupCodes && (
          <div className="bg-muted rounded-md p-4">
            <p className="mb-2 text-sm font-medium">
              Save these backup codes now. Each works once and they will not be
              shown again.
            </p>
            <ul className="grid grid-cols-2 gap-1 font-mono text-sm">
              {backupCodes.map((code) => (
                <li key={code}>{code}</li>
              ))}
            </ul>
          </div>
        )}
        {!enabled && !setup.data && (
          <Button
            className="w-fit"
            onClick={() => setup.mutate()}
            disabled={setup.isPending}
          >
            Set up two-factor
          </Button>
        )}
        {!enabled && setup.data && (
          <div className="grid gap-4 sm:grid-cols-[auto_1fr] sm:items-start">
            <img
              src={setup.data.qrDataUrl}
              alt="QR code for your authenticator app"
              className="size-40 rounded-md bg-white p-2"
            />
            <form
              className="grid gap-4"
              onSubmit={(e) => {
                e.preventDefault();
                void enableForm.handleSubmit();
              }}
            >
              <p className="text-muted-foreground text-sm">
                Scan the code, or enter{" "}
                <code className="font-mono break-all">{setup.data.secret}</code>{" "}
                manually.
              </p>
              <enableForm.AppField name="code">
                {(f) => (
                  <f.TextField
                    label="6-digit code"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                  />
                )}
              </enableForm.AppField>
              <enableForm.AppField name="password">
                {(f) => <f.PasswordField label="Current password" />}
              </enableForm.AppField>
              <div className="flex gap-2">
                <enableForm.AppForm>
                  <enableForm.SubmitButton className="w-fit">
                    Enable
                  </enableForm.SubmitButton>
                </enableForm.AppForm>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    setup.reset();
                    enableForm.reset();
                  }}
                >
                  Cancel
                </Button>
              </div>
            </form>
          </div>
        )}
        {enabled && (
          <form
            className="grid gap-4"
            onSubmit={(e) => {
              e.preventDefault();
              void disableForm.handleSubmit();
            }}
          >
            <disableForm.AppField name="password">
              {(f) => <f.PasswordField label="Confirm password to disable" />}
            </disableForm.AppField>
            <disableForm.AppForm>
              <disableForm.SubmitButton className="w-fit">
                Disable two-factor
              </disableForm.SubmitButton>
            </disableForm.AppForm>
          </form>
        )}
      </CardContent>
    </Card>
  );
}
