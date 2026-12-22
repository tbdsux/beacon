import { googleAuthUrl } from "@beacon/shared/server";
import { ORPCError } from "@orpc/server";
import { googleServiceInputSchema } from "@/lib/schemas/imports";
import { createGoogleState } from "../../auth/google-oauth";
import { requireWebsite } from "../../auth/website-access";
import { googleRedirectUri, loadGoogleApp } from "../../google";
import { authedProcedure } from "../../orpc";

/** Returns Google's consent page for one website and one read-only scope. */
export const connect = authedProcedure
  .input(googleServiceInputSchema)
  .handler(async ({ input, context }) => {
    await requireWebsite(context, input.websiteId, "manage");

    const app = await loadGoogleApp(context.db);

    if (!app) {
      throw new ORPCError("BAD_REQUEST", {
        message:
          "Google is not set up. A superadmin adds the OAuth client under Settings → Google.",
      });
    }

    const { state, codeChallenge } = await createGoogleState(
      context.redis,
      context.sessionId,
      input,
    );

    return {
      url: googleAuthUrl(app, {
        service: input.service,
        redirectUri: googleRedirectUri(),
        state,
        codeChallenge,
      }),
    };
  });
