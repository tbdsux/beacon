import { invites } from "@beacon/db-postgres";
import { ORPCError } from "@orpc/server";
import { z } from "zod";
import { adminProcedure } from "../../orpc";
import { manageableInvite } from "./_rights";

export const revoke = adminProcedure
  .input(z.object({ id: z.uuid() }))
  .handler(async ({ input, context }) => {
    const deleted = await context.db
      .delete(invites)
      .where(manageableInvite(context.user, input.id))
      .returning({ id: invites.id });

    if (deleted.length === 0) {
      throw new ORPCError("NOT_FOUND", { message: "Invite not found" });
    }

    return { ok: true };
  });
