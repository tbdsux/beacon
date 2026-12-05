import { apiKeys, users, websiteMembers } from "@beacon/db-postgres";
import { API_KEY_SCOPES } from "@beacon/shared";
import { ORPCError } from "@orpc/server";
import { and, arrayOverlaps, eq } from "drizzle-orm";
import { setWebsiteRoleInputSchema } from "@/lib/schemas/users";
import { requireWebsite } from "../../auth/website-access";
import { adminProcedure } from "../../orpc";

const WRITE_SCOPES = API_KEY_SCOPES.filter((s) => s.startsWith("write:"));

/**
 * Grants (or with role null, revokes) per-site access; the caller must manage that site.
 * Ingest trusts a website-scoped key on its own, so losing a role also drops the user's keys
 * for this site that the role no longer covers (all keys on removal, write keys as viewer).
 */
export const setWebsiteRole = adminProcedure
  .input(setWebsiteRoleInputSchema)
  .handler(async ({ input, context }) => {
    const { website } = await requireWebsite(
      context,
      input.websiteId,
      "manage",
    );

    if (website.ownerId === input.userId) {
      throw new ORPCError("BAD_REQUEST", {
        message: "The owner already has full access",
      });
    }

    const target = await context.db.query.users.findFirst({
      where: eq(users.id, input.userId),
      columns: { role: true },
    });

    if (!target) {
      throw new ORPCError("NOT_FOUND", { message: "User not found" });
    }

    const where = and(
      eq(websiteMembers.websiteId, input.websiteId),
      eq(websiteMembers.userId, input.userId),
    );

    await context.db.transaction(async (tx) => {
      if (input.role === null) {
        await tx.delete(websiteMembers).where(where);
      } else {
        await tx
          .insert(websiteMembers)
          .values({
            websiteId: input.websiteId,
            userId: input.userId,
            role: input.role,
          })
          .onConflictDoUpdate({
            target: [websiteMembers.websiteId, websiteMembers.userId],
            set: { role: input.role },
          });
      }

      // Superadmins manage every site regardless of membership.
      if (input.role === "admin" || target.role === "superadmin") {
        return;
      }

      await tx
        .delete(apiKeys)
        .where(
          and(
            eq(apiKeys.userId, input.userId),
            eq(apiKeys.websiteId, input.websiteId),
            input.role === null
              ? undefined
              : arrayOverlaps(apiKeys.scopes, WRITE_SCOPES),
          ),
        );
    });

    return { ok: true };
  });
