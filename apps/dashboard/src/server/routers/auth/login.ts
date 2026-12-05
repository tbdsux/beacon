import { users } from "@beacon/db-postgres";
import { ORPCError } from "@orpc/server";
import { eq } from "drizzle-orm";
import { loginInputSchema } from "@/lib/schemas/auth";
import { verifyPassword } from "../../auth/password";
import { isRateLimited, resetRateLimit } from "../../auth/rate-limit";
import { consumeSecondFactor } from "../../auth/second-factor";
import { createSession, sessionCookie, toSafeUser } from "../../auth/session";
import { publicProcedure } from "../../orpc";

export const login = publicProcedure
  .input(loginInputSchema)
  .handler(async ({ input, context }) => {
    const emailKey = `login:email:${input.email}`;
    const limited =
      (await isRateLimited(context.redis, `login:ip:${context.ip}`, 30, 900)) ||
      (await isRateLimited(context.redis, emailKey, 10, 900));

    if (limited) {
      throw new ORPCError("TOO_MANY_REQUESTS", {
        message: "Too many attempts. Try again in 15 minutes.",
      });
    }

    const user = await context.db.query.users.findFirst({
      where: eq(users.email, input.email),
    });

    if (!(await verifyPassword(user?.passwordHash, input.password)) || !user) {
      throw new ORPCError("UNAUTHORIZED", {
        message: "Invalid email or password",
      });
    }

    if (user.totpEnabled) {
      if (!input.totpCode) {
        return { status: "totp_required" as const };
      }

      if (!(await consumeSecondFactor(context, user, input.totpCode))) {
        throw new ORPCError("UNAUTHORIZED", {
          message: "Invalid authentication code",
        });
      }
    }

    // Only failures count toward the per-account limit (the 2FA step is a second attempt).
    await resetRateLimit(context.redis, emailKey);

    const { token, expiresAt } = await createSession(
      context.db,
      user.id,
      context,
    );

    context.resHeaders.append("set-cookie", sessionCookie(token, expiresAt));

    return { status: "ok" as const, user: toSafeUser(user) };
  });
