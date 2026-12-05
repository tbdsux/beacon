import {
  Key01Icon,
  Notification01Icon,
  ServerStack01Icon,
  Settings02Icon,
  UserGroupIcon,
  UserIcon,
} from "@hugeicons/core-free-icons";
import type { IconSvgElement } from "@hugeicons/react";
import type { FileRouteTypes } from "@/routeTree.gen";
import type { SafeUser } from "@/server/auth/session";

export interface NavItem {
  to: FileRouteTypes["to"];
  label: string;
  icon: IconSvgElement;
  /** Omitted = every signed-in user. */
  roles?: SafeUser["role"][];
}

export interface NavGroup {
  label: string;
  items: NavItem[];
}

/** The first group also holds the Websites item (rendered by the shell). */
export const NAV_GROUPS: NavGroup[] = [
  {
    label: "Analytics",
    items: [
      { to: "/settings/alerts", label: "Alerts", icon: Notification01Icon },
    ],
  },
  {
    label: "Personal",
    items: [
      { to: "/settings/account", label: "Profile", icon: UserIcon },
      { to: "/settings/api-keys", label: "API keys", icon: Key01Icon },
    ],
  },
  {
    label: "Administration",
    items: [
      {
        to: "/settings/users",
        label: "Users",
        icon: UserGroupIcon,
        roles: ["superadmin", "admin"],
      },
      {
        to: "/settings/general",
        label: "Settings",
        icon: Settings02Icon,
        roles: ["superadmin"],
      },
      {
        to: "/settings/system",
        label: "System",
        icon: ServerStack01Icon,
        roles: ["superadmin"],
      },
    ],
  },
];
