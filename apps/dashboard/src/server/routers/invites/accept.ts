import { invites, users, websiteMembers } from "@beacon/db-postgres";
import { ORPCError } from "@orpc/server";
import { eq } from "drizzle-orm";
import { acceptInviteInputSchema } from "@/lib/schemas/invites";
import { hashToken } from "../../auth/api-key";
import { hashPassword } from "../../auth/password";
import { isRateLimited } from "../../auth/rate-limit";
import { createSession, toSafeUser } from "../../auth/session";
import { publicProcedure } from "../../orpc";
import { hasPgCode } from "../../pg-error";
import { manageableWebsiteIds } from "./_rights";
import { assertUsable, invalidInvite } from "./_token";

/**
 * Creates the account and signs it in. The inviter's rights are read now, not when they made the
 * invite: without the right to the role it fails, and websites they no longer manage are left out.
 */
export const accept = publicProcedure
  .input(acceptInviteInputSchema)
  .handler(async ({ input, context }) => {
    if (await isRateLimited(context.redis, `invite:${context.ip}`, 30, 900)) {
      throw new ORPCError("TOO_MANY_REQUESTS", {
        message: "Too many attempts. Try again in 15 minutes.",
      });
    }

    const tokenHash = hashToken(input.token);
    const { invite, inviter } = assertUsable(
      await context.db.query.invites.findFirst({
        where: eq(invites.tokenHash, tokenHash),
        with: { inviter: true },
      }),
    );
    const manageable = await manageableWebsiteIds(context.db, inviter);
    const websites = invite.websites.filter((w) => manageable.has(w.websiteId));
    const passwordHash = await hashPassword(input.password);

    try {
      const { user, cookie } = await context.db.transaction(async (tx) => {
        // Deleting the row uses the link up. A second request waits for the row lock, then finds
        // nothing; a failure below rolls the delete back, so the link can be tried again.
        const used = await tx
          .delete(invites)
          .where(eq(invites.tokenHash, tokenHash))
          .returning({ id: invites.id });

        if (used.length === 0) {
          throw invalidInvite();
        }

        const [created] = await tx
          .insert(users)
          .values({
            name: input.name,
            email: invite.email ?? input.email,
            role: invite.role,
            passwordHash,
          })
          .returning();

        if (websites.length > 0) {
          await tx
            .insert(websiteMembers)
            .values(websites.map((w) => ({ ...w, userId: created!.id })))
            .onConflictDoNothing();
        }

        return {
          user: created!,
          cookie: await createSession(tx, created!.id, context),
        };
      });

      context.resHeaders.append("set-cookie", cookie);

      return toSafeUser(user);
    } catch (error) {
      if (hasPgCode(error, "23505")) {
        throw new ORPCError("CONFLICT", {
          message:
            "Couldn't create an account with this email. If you already have one, sign in instead.",
        });
      }

      throw error;
    }
  });
