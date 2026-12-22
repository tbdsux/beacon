import { invites, type Db } from "@beacon/db-postgres";
import { and, eq } from "drizzle-orm";
import type { SafeUser } from "../../auth/session";
import {
  canManageWebsite,
  listAccessibleWebsites,
} from "../../auth/website-access";

/** Admins manage the invites they made, superadmins every invite. */
export const manageableInvite = (user: SafeUser, id: string) =>
  and(
    eq(invites.id, id),
    user.role === "superadmin" ? undefined : eq(invites.invitedBy, user.id),
  );

/** The websites `user` may give others access to, as in `users.setWebsiteRole`. */
export async function manageableWebsiteIds(
  db: Db,
  user: SafeUser,
): Promise<Set<string>> {
  const websites = await listAccessibleWebsites({ db, user });

  return new Set(
    websites.filter((w) => canManageWebsite(user, w)).map((w) => w.id),
  );
}
