import { passkeys } from "@beacon/db-postgres";
import { verifyRegistration } from "@tbdhdev/auth-passkey";
import { passkeyRegisterInputSchema } from "@/lib/schemas/auth";
import { takeChallenge, verified } from "../../auth/passkey";
import { authedProcedure } from "../../orpc";

export const passkeyRegister = authedProcedure
  .input(passkeyRegisterInputSchema)
  .handler(async ({ input, context }) => {
    const expected = await takeChallenge(
      context.redis,
      input.challenge,
      `register:${context.user.id}`,
    );
    const { passkey } = await verified(
      verifyRegistration(input.response, expected),
    );

    await context.db
      .insert(passkeys)
      .values({ ...passkey, userId: context.user.id, name: input.name });

    return { ok: true };
  });
