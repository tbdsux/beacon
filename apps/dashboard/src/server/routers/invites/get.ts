import { invites } from "@beacon/db-postgres";
import { eq } from "drizzle-orm";
import { inviteTokenSchema } from "@/lib/schemas/invites";
import { hashToken } from "../../auth/api-key";
import { publicProcedure } from "../../orpc";
import { assertUsable } from "./_token";

/** What the accept page shows to whoever holds the link. */
export const get = publicProcedure
  .input(inviteTokenSchema)
  .handler(async ({ input, context }) => {
    const { invite, inviter } = assertUsable(
      await context.db.query.invites.findFirst({
        where: eq(invites.tokenHash, hashToken(input.token)),
        with: { inviter: true },
      }),
    );

    return { email: invite.email, inviterName: inviter.name };
  });
