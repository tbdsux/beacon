import { apiKeys } from "@beacon/db-postgres";
import { desc, eq } from "drizzle-orm";
import { authedProcedure } from "../../orpc";

export const list = authedProcedure.handler(({ context }) =>
  context.db.query.apiKeys.findMany({
    where: eq(apiKeys.userId, context.user.id),
    columns: { keyHash: false },
    with: { website: { columns: { name: true } } },
    orderBy: desc(apiKeys.createdAt),
  }),
);
