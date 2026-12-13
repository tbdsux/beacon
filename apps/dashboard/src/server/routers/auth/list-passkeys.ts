import { passkeys } from "@beacon/db-postgres";
import { desc, eq } from "drizzle-orm";
import { authedProcedure } from "../../orpc";

export const listPasskeys = authedProcedure.handler(({ context }) =>
  context.db.query.passkeys.findMany({
    columns: { id: true, name: true, backedUp: true, createdAt: true },
    where: eq(passkeys.userId, context.user.id),
    orderBy: desc(passkeys.createdAt),
  }),
);
