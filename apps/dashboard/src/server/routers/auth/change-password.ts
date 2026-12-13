import { sessions, users } from "@beacon/db-postgres";
import { ORPCError } from "@orpc/server";
import { eq } from "drizzle-orm";
import { changePasswordInputSchema } from "@/lib/schemas/auth";
import { checkCurrentPassword, hashPassword } from "../../auth/password";
import { createSession } from "../../auth/session";
import { authedProcedure } from "../../orpc";

/** Signs out every session, then issues this browser a fresh one (rotating its token too). */
export const changePassword = authedProcedure
  .input(changePasswordInputSchema)
  .handler(async ({ input, context }) => {
    if (!(await checkCurrentPassword(context, input.currentPassword))) {
      throw new ORPCError("BAD_REQUEST", {
        message: "Current password is incorrect",
      });
    }

    await context.db
      .update(users)
      .set({ passwordHash: await hashPassword(input.newPassword) })
      .where(eq(users.id, context.user.id));
    await context.db
      .delete(sessions)
      .where(eq(sessions.userId, context.user.id));

    context.resHeaders.append(
      "set-cookie",
      await createSession(context.db, context.user.id, context),
    );

    return { ok: true };
  });
