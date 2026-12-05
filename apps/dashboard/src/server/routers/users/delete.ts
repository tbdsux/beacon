import { users, websites } from "@beacon/db-postgres";
import { ORPCError } from "@orpc/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { superadminProcedure } from "../../orpc";
import { assertOtherSuperadminRemains } from "./_guard";

/** Websites the user owned move to the superadmin deleting them, so no analytics are lost. */
export const remove = superadminProcedure
  .input(z.object({ id: z.uuid() }))
  .handler(async ({ input, context }) => {
    if (input.id === context.user.id) {
      throw new ORPCError("BAD_REQUEST", {
        message: "You can't delete your own account",
      });
    }

    const deleted = await context.db.transaction(async (tx) => {
      await assertOtherSuperadminRemains(tx, input.id);
      await tx
        .update(websites)
        .set({ ownerId: context.user.id })
        .where(eq(websites.ownerId, input.id));

      return tx
        .delete(users)
        .where(eq(users.id, input.id))
        .returning({ id: users.id });
    });

    if (deleted.length === 0) {
      throw new ORPCError("NOT_FOUND");
    }

    return { ok: true };
  });
