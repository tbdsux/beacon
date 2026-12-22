import { invites } from "@beacon/db-postgres";
import { desc, gt } from "drizzle-orm";
import { adminProcedure } from "../../orpc";

/** Pending invites; the maintenance job deletes expired ones. */
export const list = adminProcedure.handler(({ context }) =>
  context.db.query.invites.findMany({
    columns: {
      id: true,
      email: true,
      role: true,
      websites: true,
      expiresAt: true,
    },
    with: { inviter: { columns: { id: true, name: true } } },
    where: gt(invites.expiresAt, new Date()),
    orderBy: desc(invites.createdAt),
  }),
);
