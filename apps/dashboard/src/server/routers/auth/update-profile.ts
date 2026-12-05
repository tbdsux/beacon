import { users } from "@beacon/db-postgres";
import { ORPCError } from "@orpc/server";
import { eq } from "drizzle-orm";
import { updateProfileInputSchema } from "@/lib/schemas/auth";
import { checkCurrentPassword } from "../../auth/password";
import { authedProcedure } from "../../orpc";
import { hasPgCode } from "../../pg-error";

/** The email is the login, so changing it needs the current password. */
export const updateProfile = authedProcedure
  .input(updateProfileInputSchema)
  .handler(async ({ input, context }) => {
    if (
      input.email !== context.user.email &&
      !(await checkCurrentPassword(context, input.currentPassword))
    ) {
      throw new ORPCError("BAD_REQUEST", {
        message: "Current password is incorrect",
      });
    }

    try {
      await context.db
        .update(users)
        .set({ name: input.name, email: input.email })
        .where(eq(users.id, context.user.id));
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
