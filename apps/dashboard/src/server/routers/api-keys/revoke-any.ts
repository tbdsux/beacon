import { apiKeys } from "@beacon/db-postgres";
import { ORPCError } from "@orpc/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { requireWebsite } from "../../auth/website-access";
import { adminProcedure } from "../../orpc";
import { assertCanAssign } from "../users/_guard";

/**
 * Admin revoke of the keys listAll shows them: not a superadmin's, and only global keys or keys
 * for websites they can access.
 */
export const revokeAny = adminProcedure
  .input(z.object({ id: z.uuid() }))
  .handler(async ({ input, context }) => {
    const key = await context.db.query.apiKeys.findFirst({
      where: eq(apiKeys.id, input.id),
      columns: { id: true, websiteId: true },
      with: { user: { columns: { role: true } } },
    });

    if (!key) {
      throw new ORPCError("NOT_FOUND");
    }

    assertCanAssign(context.user, key.user.role);

    if (key.websiteId) {
      await requireWebsite(context, key.websiteId, "view");
    }

    await context.db.delete(apiKeys).where(eq(apiKeys.id, key.id));

    return { ok: true };
  });
