import { sessions } from "@beacon/db-postgres";
import { eq } from "drizzle-orm";
import { clearSessionCookie } from "../../auth/session";
import { authedProcedure } from "../../orpc";

export const logout = authedProcedure.handler(async ({ context }) => {
  await context.db.delete(sessions).where(eq(sessions.id, context.sessionId));
  context.resHeaders.append("set-cookie", clearSessionCookie());

  return { ok: true };
});
