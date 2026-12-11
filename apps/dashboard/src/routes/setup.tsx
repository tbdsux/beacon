import {
  createFileRoute,
  redirect,
  useNavigate,
  useRouter,
} from "@tanstack/react-router";
import { toast } from "sonner";
import { useAppForm } from "@/components/form/use-app-form";
import { AuthCard } from "@/features/auth/auth-card";
import { authStateQuery } from "@/features/auth/auth-state-query";
import { errorMessage } from "@/lib/errors";
import { client } from "@/lib/orpc-client";
import { setupAdminInputSchema } from "@/lib/schemas/auth";

export const Route = createFileRoute("/setup")({
  beforeLoad: async ({ context }) => {
    const auth = await context.queryClient.fetchQuery(authStateQuery);

    if (!auth.setupRequired) {
      throw redirect({ to: "/" });
    }
  },
  head: () => ({ meta: [{ title: "Set up Beacon" }] }),
  component: SetupPage,
});

function SetupPage() {
  const navigate = useNavigate();
  const router = useRouter();
  const { queryClient } = Route.useRouteContext();
  const form = useAppForm({
    defaultValues: {
      instanceName: "Beacon",
      name: "",
      email: "",
      password: "",
    },
    validators: { onSubmit: setupAdminInputSchema },
    onSubmit: async ({ value }) => {
      try {
        await client.auth.setupAdmin(value);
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
      title="Create the superadmin account"
      description="This runs once. Setup locks permanently after the first account exists."
    >
      <form
        className="grid gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          void form.handleSubmit();
        }}
      >
        <form.AppField name="instanceName">
          {(f) => <f.TextField label="Instance name" />}
        </form.AppField>
        <form.AppField name="name">
          {(f) => <f.TextField label="Your name" autoComplete="name" />}
        </form.AppField>
        <form.AppField name="email">
          {(f) => (
            <f.TextField label="Email" type="email" autoComplete="email" />
          )}
        </form.AppField>
        <form.AppField name="password">
          {(f) => (
            <f.PasswordField
              label="Password"
              autoComplete="new-password"
              strength
            />
          )}
        </form.AppField>
        <form.AppForm>
          <form.SubmitButton className="w-full">
            Create account
          </form.SubmitButton>
        </form.AppForm>
      </form>
    </AuthCard>
  );
}
