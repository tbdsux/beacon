import {
  createFileRoute,
  redirect,
  useNavigate,
  useRouter,
} from "@tanstack/react-router";
import { useState } from "react";
import { toast } from "sonner";
import { useAppForm } from "@/components/form/use-app-form";
import { Button } from "@/components/ui/button";
import { AuthCard } from "@/features/auth/auth-card";
import { authStateQuery } from "@/features/auth/auth-state-query";
import { errorMessage } from "@/lib/errors";
import { client } from "@/lib/orpc-client";
import { loginInputSchema } from "@/lib/schemas/auth";

export const Route = createFileRoute("/login")({
  beforeLoad: async ({ context }) => {
    const auth = await context.queryClient.fetchQuery(authStateQuery);

    if (auth.setupRequired) {
      throw redirect({ to: "/setup" });
    }

    if (auth.user) {
      throw redirect({ to: "/" });
    }
  },
  head: () => ({ meta: [{ title: "Sign in · Beacon" }] }),
  component: LoginPage,
});

function LoginPage() {
  const navigate = useNavigate();
  const router = useRouter();
  const { queryClient } = Route.useRouteContext();
  const [needsCode, setNeedsCode] = useState(false);
  const form = useAppForm({
    defaultValues: { email: "", password: "", totpCode: "" },
    validators: { onSubmit: loginInputSchema },
    onSubmit: async ({ value }) => {
      try {
        const result = await client.auth.login(value);

        if (result.status === "totp_required") {
          setNeedsCode(true);

          return;
        }

        // Nothing cached for a previous user may survive into this session.
        queryClient.clear();
        await router.invalidate();
        await navigate({ to: "/" });
      } catch (error) {
        toast.error(errorMessage(error));
      }
    },
  });

  return (
    <AuthCard
      title={needsCode ? "Two-factor authentication" : "Sign in"}
      description={
        needsCode
          ? "Enter the 6-digit code from your authenticator app, or a backup code."
          : "Sign in to your Beacon dashboard."
      }
    >
      <form
        className="grid gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          void form.handleSubmit();
        }}
      >
        <div className={needsCode ? "hidden" : "grid gap-4"}>
          <form.AppField name="email">
            {(f) => (
              <f.TextField label="Email" type="email" autoComplete="email" />
            )}
          </form.AppField>
          <form.AppField name="password">
            {(f) => <f.PasswordField label="Password" />}
          </form.AppField>
        </div>
        {needsCode && (
          <form.AppField name="totpCode">
            {(f) => (
              <f.TextField
                label="Authentication code"
                autoComplete="one-time-code"
                autoCapitalize="none"
                autoFocus
              />
            )}
          </form.AppField>
        )}
        <form.AppForm>
          <form.SubmitButton className="w-full">
            {needsCode ? "Verify" : "Sign in"}
          </form.SubmitButton>
        </form.AppForm>
        {needsCode && (
          <Button
            type="button"
            variant="ghost"
            onClick={() => {
              form.setFieldValue("totpCode", "");
              setNeedsCode(false);
            }}
          >
            Back
          </Button>
        )}
      </form>
    </AuthCard>
  );
}
