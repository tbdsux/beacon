import { passkeys } from "@beacon/db-postgres";
import { ORPCError } from "@orpc/server";
import { registrationOptions } from "@tbdhdev/auth-passkey";
import { eq } from "drizzle-orm";
import { passwordConfirmInputSchema } from "@/lib/schemas/auth";
import { relyingParty, saveChallenge } from "../../auth/passkey";
import { checkCurrentPassword } from "../../auth/password";
import { authedProcedure } from "../../orpc";

/** Needs the password, so a hijacked session can't add a passkey of its own. */
export const passkeyRegisterOptions = authedProcedure
  .input(passwordConfirmInputSchema)
  .handler(async ({ input, context }) => {
    if (!(await checkCurrentPassword(context, input.password))) {
      throw new ORPCError("BAD_REQUEST", { message: "Password is incorrect" });
    }

    const options = registrationOptions({
      rpId: relyingParty().rpId,
      rpName: "Beacon",
      user: {
        id: context.user.id,
        name: context.user.email,
        displayName: context.user.name,
      },
      excludeCredentials: await context.db.query.passkeys.findMany({
        columns: { credentialID: true, transports: true },
        where: eq(passkeys.userId, context.user.id),
      }),
    });

    await saveChallenge(
      context.redis,
      options.challenge,
      `register:${context.user.id}`,
    );

    // Sign-in asks for any passkey without an email first, which finds only discoverable ones.
    return {
      ...options,
      authenticatorSelection: {
        ...options.authenticatorSelection,
        residentKey: "required" as const,
        requireResidentKey: true,
      },
    };
  });
