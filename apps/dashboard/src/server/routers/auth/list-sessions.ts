import { sessions } from "@beacon/db-postgres";
import { and, desc, eq, gt } from "drizzle-orm";
import { authedProcedure } from "../../orpc";

export const listSessions = authedProcedure.handler(async ({ context }) => {
  const rows = await context.db
    .select({
      id: sessions.id,
      ipAddress: sessions.ipAddress,
      userAgent: sessions.userAgent,
      lastSeenAt: sessions.lastSeenAt,
      createdAt: sessions.createdAt,
    })
    .from(sessions)
    .where(
      and(
        eq(sessions.userId, context.user.id),
        gt(sessions.expiresAt, new Date()),
      ),
    )
    .orderBy(desc(sessions.lastSeenAt));

  return rows.map((row) => ({ ...row, current: row.id === context.sessionId }));
});
