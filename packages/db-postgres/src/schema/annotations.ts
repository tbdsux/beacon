import { index, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { appSchema } from "./_schema";
import { users } from "./users";
import { websites } from "./websites";

export const annotations = appSchema.table(
  "annotations",
  {
    id: uuid().primaryKey().defaultRandom(),
    websiteId: uuid()
      .notNull()
      .references(() => websites.id, { onDelete: "cascade" }),
    title: text().notNull(),
    description: text(),
    category: text().notNull().default("deploy"),
    occurredAt: timestamp({ withTimezone: true }).notNull(),
    createdBy: uuid().references(() => users.id, { onDelete: "set null" }),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index().on(t.websiteId, t.occurredAt), index().on(t.createdBy)],
);
