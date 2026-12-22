import { useQuery } from "@tanstack/react-query";
import {
  createFileRoute,
  Link,
  useLocation,
  useNavigate,
} from "@tanstack/react-router";
import { toast } from "sonner";
import { useAppForm } from "@/components/form/use-app-form";
import { Skeleton } from "@/components/ui/skeleton";
import { AuthCard } from "@/features/auth/auth-card";
import { errorMessage } from "@/lib/errors";
import { client, orpc } from "@/lib/orpc-client";
import { acceptInviteInputSchema } from "@/lib/schemas/invites";

export const Route = createFileRoute("/invite")({
  head: () => ({
    meta: [
      { title: "Accept your invite · Beacon" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: InvitePage,
});

/** The token is in the URL's fragment, so the server never sees it in a page request. */
function InvitePage() {
  const token = useLocation({ select: (l) => l.hash });
  const invite = useQuery({
    ...orpc.invites.get.queryOptions({ input: { token } }),
    // Accepting uses the link up; a refetch would swap the form for "no longer works" meanwhile.
    staleTime: Infinity,
  });

  if (invite.isError) {
    return (
      <AuthCard
        title="Invite not available"
        description={errorMessage(invite.error)}
      >
        <Link to="/login" className="text-brand text-sm underline">
          Go to sign in
        </Link>
      </AuthCard>
    );
  }

  if (!invite.data) {
    return (
      <main className="flex min-h-dvh items-center justify-center p-4">
        <Skeleton className="h-96 w-full max-w-sm" />
      </main>
    );
  }

  return <AcceptForm token={token} invite={invite.data} />;
}

function AcceptForm({
  token,
  invite,
}: {
  token: string;
  invite: { email: string | null; inviterName: string };
}) {
  const navigate = useNavigate();
  const form = useAppForm({
    defaultValues: { token, name: "", email: invite.email ?? "", password: "" },
    validators: { onSubmit: acceptInviteInputSchema },
    onSubmit: async ({ value }) => {
      try {
        await client.invites.accept(value);
        // A document load, so that nothing cached for a previous user survives and this page doesn't
        // look the used link up again while the dashboard loads.
        await navigate({ to: "/", reloadDocument: true, replace: true });
        // Keeps the button busy until the browser has left the page.
        await new Promise(() => {});
      } catch (error) {
        toast.error(errorMessage(error));
      }
    },
  });

  return (
    <AuthCard
      title="Create your account"
      description={`${invite.inviterName} invited you to their Beacon analytics.`}
    >
      <form
        className="grid gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          void form.handleSubmit();
        }}
      >
        <form.AppField name="name">
          {(f) => <f.TextField label="Your name" autoComplete="name" />}
        </form.AppField>
        <form.AppField name="email">
          {(f) => (
            <f.TextField
              label="Email"
              type="email"
              autoComplete="username"
              readOnly={invite.email !== null}
              description={
                invite.email !== null
                  ? "You sign in with the address you were invited at."
                  : undefined
              }
            />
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
