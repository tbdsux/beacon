import { sessions } from "@beacon/db-postgres";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { authedProcedure } from "../../orpc";

export const revokeSession = authedProcedure
  .input(z.object({ id: z.string().min(1) }))
  .handler(async ({ input, context }) => {
    await context.db
      .delete(sessions)
      .where(
        and(eq(sessions.id, input.id), eq(sessions.userId, context.user.id)),
      );

    return { ok: true };
  });
