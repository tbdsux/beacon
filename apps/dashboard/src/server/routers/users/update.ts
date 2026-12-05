import { sessions, users } from "@beacon/db-postgres";
import { ORPCError } from "@orpc/server";
import { eq } from "drizzle-orm";
import { updateUserInputSchema } from "@/lib/schemas/users";
import { hashPassword } from "../../auth/password";
import { adminProcedure } from "../../orpc";
import { hasPgCode } from "../../pg-error";
import {
  assertCanAssign,
  assertCanEdit,
  assertOtherSuperadminRemains,
} from "./_guard";

/**
 * A password reset signs the user out everywhere. Your own row only takes a new name here:
 * email and password changes go through Account settings, which ask for the current password.
 * Only a superadmin can change someone else's email or password.
 */
export const update = adminProcedure
  .input(updateUserInputSchema)
  .handler(async ({ input, context }) => {
    const target = await context.db.query.users.findFirst({
      where: eq(users.id, input.id),
    });

    if (!target) {
      throw new ORPCError("NOT_FOUND");
    }

    const self = target.id === context.user.id;

    if (self && input.role !== target.role) {
      throw new ORPCError("BAD_REQUEST", {
        message: "You can't change your own role",
      });
    }

    if (self && (input.email !== target.email || input.password)) {
      throw new ORPCError("BAD_REQUEST", {
        message: "Change your own email or password under Account settings",
      });
    }

    assertCanAssign(context.user, target.role, input.role);

    if (!self) {
      assertCanEdit(context.user, target, input);
    }

    const passwordHash = input.password
      ? await hashPassword(input.password)
      : undefined;

    try {
      await context.db.transaction(async (tx) => {
        // Not only when `target` was read as a superadmin: that read predates the lock, and a
        // concurrent promotion may since have made it the last one.
        if (input.role !== "superadmin") {
          await assertOtherSuperadminRemains(tx, target.id);
        }

        await tx
          .update(users)
          .set({
            name: input.name,
            email: input.email,
            role: input.role,
            ...(passwordHash && { passwordHash }),
          })
          .where(eq(users.id, input.id));

        if (passwordHash) {
          await tx.delete(sessions).where(eq(sessions.userId, target.id));
        }
      });
    } catch (error) {
      if (hasPgCode(error, "23505")) {
        throw new ORPCError("CONFLICT", {
          message: "A user with this email already exists",
        });
      }

      throw error;
    }

    return { ok: true };
  });
