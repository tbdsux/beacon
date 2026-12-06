import {
  ArrowRight01Icon,
  GlobalIcon,
  Logout01Icon,
} from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { ORPCError } from "@orpc/client";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Link,
  useLocation,
  useMatchRoute,
  useNavigate,
  useRouteContext,
  useRouter,
} from "@tanstack/react-router";
import { type ReactNode, useEffect, useState } from "react";
import { toast } from "sonner";
import { Logo } from "@/components/logo";
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb";
import { Button } from "@/components/ui/button";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import { Separator } from "@/components/ui/separator";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarInset,
  SidebarMenu,
  SidebarMenuAction,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarMenuSub,
  SidebarMenuSubButton,
  SidebarMenuSubItem,
  SidebarProvider,
  SidebarRail,
  SidebarTrigger,
  useSidebar,
} from "@/components/ui/sidebar";
import { ThemeToggle } from "@/features/theme/theme-toggle";
import { errorMessage } from "@/lib/errors";
import { client, orpc } from "@/lib/orpc-client";
import { NAV_GROUPS } from "./nav-items";

export function AppShell({ children }: { children: ReactNode }) {
  const { sidebarOpen } = useRouteContext({ from: "/_authed" });

  return (
    <SidebarProvider defaultOpen={sidebarOpen}>
      <AppSidebar />
      <SidebarInset className="min-w-0">
        <header className="flex h-12 items-center justify-between gap-2 border-b px-4">
          <div className="flex min-w-0 items-center gap-2">
            <SidebarTrigger className="-ml-1" />
            <Separator
              orientation="vertical"
              className="mr-2 data-[orientation=vertical]:h-4"
            />
            <AppBreadcrumbs />
          </div>
          <ThemeToggle />
        </header>
        <div className="p-4 md:p-8">{children}</div>
      </SidebarInset>
    </SidebarProvider>
  );
}

/** Sidebar group › page › site, using the sidebar's own labels. */
function AppBreadcrumbs() {
  const matchRoute = useMatchRoute();
  const { data: sites } = useQuery(orpc.websites.list.queryOptions());
  const site = matchRoute({ to: "/websites/$websiteId" });
  const siteName = site && sites?.find((s) => s.id === site.websiteId)?.name;
  const navItem = NAV_GROUPS.flatMap((group) =>
    group.items.map((item) => ({ ...item, group: group.label })),
  ).find((item) => matchRoute({ to: item.to, fuzzy: true }));
  const page =
    navItem ??
    ((site || matchRoute({ to: "/" })) && {
      group: NAV_GROUPS[0]?.label,
      label: "Websites",
    });

  if (!page) return null;

  return (
    <Breadcrumb className="min-w-0">
      <BreadcrumbList className="flex-nowrap">
        <BreadcrumbItem className="hidden md:inline-flex">
          {page.group}
        </BreadcrumbItem>
        <BreadcrumbSeparator className="hidden md:block" />
        <BreadcrumbItem>
          {site ? (
            <BreadcrumbLink asChild>
              <Link to="/">{page.label}</Link>
            </BreadcrumbLink>
          ) : (
            <BreadcrumbPage>{page.label}</BreadcrumbPage>
          )}
        </BreadcrumbItem>
        {siteName && (
          <>
            <BreadcrumbSeparator />
            <BreadcrumbItem className="min-w-0">
              <BreadcrumbPage className="truncate">{siteName}</BreadcrumbPage>
            </BreadcrumbItem>
          </>
        )}
      </BreadcrumbList>
    </Breadcrumb>
  );
}

function AppSidebar() {
  const { user, instanceName } = useRouteContext({ from: "/_authed" });
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const router = useRouter();
  const matchRoute = useMatchRoute();
  const { setOpenMobile } = useSidebar();
  const pathname = useLocation({ select: (l) => l.pathname });
  const [signingOut, setSigningOut] = useState(false);

  // The mobile sidebar is a sheet: close it once a link navigates.
  useEffect(() => setOpenMobile(false), [pathname, setOpenMobile]);

  const logout = async () => {
    setSigningOut(true);

    try {
      await client.auth.logout().catch((error: unknown) => {
        // The session already expired or was revoked: that is signed out too.
        if (!(error instanceof ORPCError && error.code === "UNAUTHORIZED")) {
          throw error;
        }
      });
      queryClient.clear();
      await router.invalidate();
      await navigate({ to: "/login" });
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setSigningOut(false);
    }
  };

  return (
    <Sidebar collapsible="icon">
      <SidebarHeader>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton
              asChild
              tooltip={instanceName}
              className="font-semibold"
            >
              <Link to="/">
                <Logo />
                <span>{instanceName}</span>
              </Link>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>
      <SidebarContent>
        {NAV_GROUPS.map((group, i) => {
          const items = group.items.filter(
            (item) => !item.roles || item.roles.includes(user.role),
          );

          if (i > 0 && !items.length) return null;

          return (
            <SidebarGroup key={group.label}>
              <SidebarGroupLabel>{group.label}</SidebarGroupLabel>
              <SidebarMenu>
                {i === 0 && <WebsitesNavItem />}
                {items.map((item) => (
                  <SidebarMenuItem key={item.to}>
                    <SidebarMenuButton
                      asChild
                      tooltip={item.label}
                      isActive={!!matchRoute({ to: item.to, fuzzy: true })}
                    >
                      <Link to={item.to}>
                        <HugeiconsIcon strokeWidth={2} icon={item.icon} />
                        <span>{item.label}</span>
                      </Link>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                ))}
              </SidebarMenu>
            </SidebarGroup>
          );
        })}
      </SidebarContent>
      <SidebarFooter>
        <div className="flex items-center gap-2 px-2 pb-2 group-data-[collapsible=icon]:p-0">
          <div className="min-w-0 flex-1 text-sm group-data-[collapsible=icon]:hidden">
            <div className="truncate font-medium">{user.name}</div>
            <div className="text-muted-foreground truncate text-xs">
              {user.email}
            </div>
          </div>
          <Button
            variant="ghost"
            size="icon"
            className="size-8"
            onClick={() => void logout()}
            disabled={signingOut}
            aria-label="Sign out"
          >
            <HugeiconsIcon
              strokeWidth={2}
              icon={Logout01Icon}
              className="size-4"
            />
          </Button>
        </div>
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  );
}

/** Label links to the websites page; the chevron expands the site list. */
function WebsitesNavItem() {
  const matchRoute = useMatchRoute();
  const { data: sites } = useQuery(orpc.websites.list.queryOptions());

  return (
    <Collapsible asChild defaultOpen>
      <SidebarMenuItem>
        <SidebarMenuButton
          asChild
          tooltip="Websites"
          isActive={!!matchRoute({ to: "/" })}
        >
          <Link to="/">
            <HugeiconsIcon strokeWidth={2} icon={GlobalIcon} />
            <span>Websites</span>
          </Link>
        </SidebarMenuButton>
        {!!sites?.length && (
          <>
            <CollapsibleTrigger asChild>
              <SidebarMenuAction className="transition-transform data-[state=open]:rotate-90">
                <HugeiconsIcon strokeWidth={2} icon={ArrowRight01Icon} />
                <span className="sr-only">Toggle website list</span>
              </SidebarMenuAction>
            </CollapsibleTrigger>
            <CollapsibleContent>
              <SidebarMenuSub>
                {sites.map((site) => (
                  <SidebarMenuSubItem key={site.id}>
                    <SidebarMenuSubButton
                      asChild
                      isActive={
                        !!matchRoute({
                          to: "/websites/$websiteId",
                          params: { websiteId: site.id },
                        })
                      }
                    >
                      <Link
                        to="/websites/$websiteId"
                        params={{ websiteId: site.id }}
                        search={{}}
                      >
                        <span>{site.name}</span>
                      </Link>
                    </SidebarMenuSubButton>
                  </SidebarMenuSubItem>
                ))}
              </SidebarMenuSub>
            </CollapsibleContent>
          </>
        )}
      </SidebarMenuItem>
    </Collapsible>
  );
}
