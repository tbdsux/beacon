import { useQueryClient } from "@tanstack/react-query";
import { createFileRoute, useRouter } from "@tanstack/react-router";
import { PageHeader } from "@/components/layout/page-header";
import { authStateQuery } from "@/features/auth/auth-state-query";
import { ChangePasswordCard } from "@/features/settings/account/change-password-card";
import { PasskeysCard } from "@/features/settings/account/passkeys-card";
import { ProfileCard } from "@/features/settings/account/profile-card";
import { SessionsCard } from "@/features/settings/account/sessions-card";
import { TwoFactorCard } from "@/features/settings/account/two-factor-card";
import { useSupportsPasskeys } from "@/hooks/use-supports-passkeys";
import { orpc } from "@/lib/orpc-client";

export const Route = createFileRoute("/_authed/settings/account")({
  head: () => ({ meta: [{ title: "Account · Beacon" }] }),
  component: AccountPage,
});

function AccountPage() {
  const { user } = Route.useRouteContext();
  const queryClient = useQueryClient();
  const router = useRouter();
  const supportsPasskeys = useSupportsPasskeys();

  const refresh = () => {
    void queryClient.invalidateQueries(authStateQuery);
    void queryClient.invalidateQueries({
      queryKey: orpc.auth.listSessions.key(),
    });
    void router.invalidate();
  };

  return (
    <>
      <PageHeader
        title="Profile"
        description="Profile, password, passkeys, two-factor authentication and sessions."
      />
      <div className="grid gap-6 lg:grid-cols-2">
        <ProfileCard user={user} onChanged={refresh} />
        <ChangePasswordCard onChanged={refresh} />
        <div className="grid gap-6 lg:col-span-2">
          {supportsPasskeys && <PasskeysCard />}
          <TwoFactorCard enabled={user.totpEnabled} onChanged={refresh} />
          <SessionsCard />
        </div>
      </div>
    </>
  );
}
