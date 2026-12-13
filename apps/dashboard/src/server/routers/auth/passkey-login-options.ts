import { ORPCError } from "@orpc/server";
import { authenticationOptions } from "@tbdhdev/auth-passkey";
import { relyingParty, saveChallenge } from "../../auth/passkey";
import { isRateLimited } from "../../auth/rate-limit";
import { publicProcedure } from "../../orpc";

/** No allowed credentials: the browser offers whichever of the user's passkeys fit. */
export const passkeyLoginOptions = publicProcedure.handler(
  async ({ context }) => {
    // Shares the password form's per-IP budget; each try needs new options.
    if (await isRateLimited(context.redis, `login:ip:${context.ip}`, 30, 900)) {
      throw new ORPCError("TOO_MANY_REQUESTS", {
        message: "Too many attempts. Try again in 15 minutes.",
      });
    }

    const options = authenticationOptions({ rpId: relyingParty().rpId });

    await saveChallenge(context.redis, options.challenge, "login");

    return options;
  },
);
