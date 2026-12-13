import { passkeys } from "@beacon/db-postgres";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { authedProcedure } from "../../orpc";

export const deletePasskey = authedProcedure
  .input(z.object({ id: z.uuid() }))
  .handler(async ({ input, context }) => {
    await context.db
      .delete(passkeys)
      .where(
        and(eq(passkeys.id, input.id), eq(passkeys.userId, context.user.id)),
      );

    return { ok: true };
  });
