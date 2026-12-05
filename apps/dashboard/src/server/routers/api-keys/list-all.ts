import { apiKeys } from "@beacon/db-postgres";
import { desc } from "drizzle-orm";
import { listAccessibleWebsites } from "../../auth/website-access";
import { adminProcedure } from "../../orpc";

/**
 * Keys for admins auditing or revoking a leaked key. Admins see the keys they could revoke:
 * not a superadmin's, and only global ones or ones for websites they can access.
 */
export const listAll = adminProcedure.handler(async ({ context }) => {
  const keys = await context.db.query.apiKeys.findMany({
    columns: { keyHash: false },
    with: {
      website: { columns: { name: true } },
      user: { columns: { name: true, email: true, role: true } },
    },
    orderBy: desc(apiKeys.createdAt),
  });

  if (context.user.role === "superadmin") {
    return keys;
  }

  const sites = new Set(
    (await listAccessibleWebsites(context)).map((s) => s.id),
  );

  return keys.filter(
    (k) =>
      k.user.role !== "superadmin" && (!k.websiteId || sites.has(k.websiteId)),
  );
});
