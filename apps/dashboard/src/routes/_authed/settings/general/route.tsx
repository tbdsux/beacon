import {
  createFileRoute,
  Link,
  Outlet,
  redirect,
} from "@tanstack/react-router";
import { PageHeader } from "@/components/layout/page-header";

export const Route = createFileRoute("/_authed/settings/general")({
  beforeLoad: ({ context }) => {
    if (context.user.role !== "superadmin") {
      throw redirect({ to: "/" });
    }
  },
  head: () => ({ meta: [{ title: "Settings · Beacon" }] }),
  component: SettingsLayout,
});

const SECTIONS = [
  { to: "/settings/general", label: "General" },
  { to: "/settings/general/tracking", label: "Tracking" },
  { to: "/settings/general/privacy", label: "Privacy & retention" },
  { to: "/settings/general/email", label: "Email" },
  { to: "/settings/general/google", label: "Google" },
] as const;

function SettingsLayout() {
  return (
    <>
      <PageHeader
        title="Settings"
        description="Instance-wide tracking, privacy, retention, email and Google."
      />
      <div className="grid gap-6 md:grid-cols-[180px_minmax(0,1fr)] md:gap-10 xl:grid-cols-[minmax(220px,1fr)_minmax(0,4fr)] xl:gap-16">
        <nav
          aria-label="Settings sections"
          className="-mx-1 flex gap-1 overflow-x-auto px-1 md:mx-0 md:max-w-xs md:flex-col md:px-0"
        >
          {SECTIONS.map((s) => (
            <Link
              key={s.to}
              to={s.to}
              activeOptions={{ exact: true }}
              className="text-muted-foreground hover:bg-muted hover:text-foreground data-[status=active]:bg-muted data-[status=active]:text-foreground shrink-0 rounded-md px-3 py-2 text-sm whitespace-nowrap data-[status=active]:font-medium"
            >
              {s.label}
            </Link>
          ))}
        </nav>
        <div className="min-w-0">
          <Outlet />
        </div>
      </div>
    </>
  );
}
