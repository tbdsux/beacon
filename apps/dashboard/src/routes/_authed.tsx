import { createFileRoute, Outlet, redirect } from "@tanstack/react-router";
import { authStateQuery } from "@/features/auth/auth-state-query";
import { AppShell } from "@/features/layout/app-shell";

export const Route = createFileRoute("/_authed")({
  beforeLoad: async ({ context }) => {
    const auth = await context.queryClient.fetchQuery(authStateQuery);

    if (auth.setupRequired) {
      throw redirect({ to: "/setup" });
    }

    if (!auth.user) {
      throw redirect({ to: "/login" });
    }

    return {
      user: auth.user,
      instanceName: auth.instanceName,
      sidebarOpen: auth.sidebarOpen,
    };
  },
  component: () => (
    <AppShell>
      <Outlet />
    </AppShell>
  ),
});
