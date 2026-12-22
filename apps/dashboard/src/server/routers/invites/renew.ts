import { invites } from "@beacon/db-postgres";
import { ORPCError } from "@orpc/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { adminProcedure } from "../../orpc";
import { assertCanAssign } from "../users/_guard";
import { deliverInvite } from "./_deliver";
import { manageableInvite } from "./_rights";
import { newInviteToken } from "./_token";

/**
 * Replaces the link (the old one stops working) and emails it again. Whoever renews an invite
 * becomes its inviter, so a superadmin can revive one whose inviter lost their rights.
 */
export const renew = adminProcedure
  .input(z.object({ id: z.uuid() }))
  .handler(async ({ input, context }) => {
    const invite = await context.db.query.invites.findFirst({
      where: manageableInvite(context.user, input.id),
    });

    if (!invite) {
      throw new ORPCError("NOT_FOUND", { message: "Invite not found" });
    }

    assertCanAssign(context.user, invite.role);

    const { token, columns } = newInviteToken();
    const [renewed] = await context.db
      .update(invites)
      .set({ ...columns, invitedBy: context.user.id })
      .where(eq(invites.id, invite.id))
      .returning({ email: invites.email });

    // Accepted or revoked since it was read.
    if (!renewed) {
      throw new ORPCError("NOT_FOUND", { message: "Invite not found" });
    }

    return deliverInvite(context.db, context.user.name, renewed.email, token);
  });
