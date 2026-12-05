import { index, primaryKey, uuid } from "drizzle-orm/pg-core";
import { appSchema, memberRoleEnum } from "./_schema";
import { users } from "./users";
import { websites } from "./websites";

export const websiteMembers = appSchema.table(
  "website_members",
  {
    websiteId: uuid()
      .notNull()
      .references(() => websites.id, { onDelete: "cascade" }),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    role: memberRoleEnum().notNull().default("viewer"),
  },
  (t) => [
    primaryKey({ columns: [t.websiteId, t.userId] }),
    index().on(t.userId),
  ],
);
