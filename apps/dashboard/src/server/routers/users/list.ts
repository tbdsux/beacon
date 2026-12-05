import { users } from "@beacon/db-postgres";
import { asc } from "drizzle-orm";
import { adminProcedure } from "../../orpc";

export const list = adminProcedure.handler(({ context }) =>
  context.db.query.users.findMany({
    columns: {
      id: true,
      email: true,
      name: true,
      role: true,
      totpEnabled: true,
      createdAt: true,
    },
    with: { memberships: { columns: { websiteId: true, role: true } } },
    orderBy: asc(users.createdAt),
  }),
);
