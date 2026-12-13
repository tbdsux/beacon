import { passkeys } from "@beacon/db-postgres";
import { ORPCError } from "@orpc/server";
import { verifyAuthentication } from "@tbdhdev/auth-passkey";
import { eq } from "drizzle-orm";
import { passkeyLoginInputSchema } from "@/lib/schemas/auth";
import { takeChallenge, verified } from "../../auth/passkey";
import { createSession, toSafeUser } from "../../auth/session";
import { publicProcedure } from "../../orpc";

/** The authenticator already checked a PIN or biometric (user verification), so there is no TOTP step. */
export const passkeyLogin = publicProcedure
  .input(passkeyLoginInputSchema)
  .handler(async ({ input, context }) => {
    const expected = await takeChallenge(
      context.redis,
      input.challenge,
      "login",
    );
    const passkey = await context.db.query.passkeys.findFirst({
      where: eq(passkeys.credentialID, input.response.id),
      with: { user: true },
    });

    if (!passkey) {
      throw new ORPCError("UNAUTHORIZED", {
        message: "This passkey is not registered here",
      });
    }

    const counter = await verified(
      verifyAuthentication(input.response, expected, passkey),
    );

    await context.db
      .update(passkeys)
      .set({ counter })
      .where(eq(passkeys.id, passkey.id));
    context.resHeaders.append(
      "set-cookie",
      await createSession(context.db, passkey.userId, context),
    );

    return { user: toSafeUser(passkey.user) };
  });
