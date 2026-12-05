import type { ApiKeyScope } from "@beacon/shared";
import { index, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { appSchema } from "./_schema";
import { users } from "./users";
import { websites } from "./websites";

export const apiKeys = appSchema.table(
  "api_keys",
  {
    id: uuid().primaryKey().defaultRandom(),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    /** Null = key works for every website the owner can access. */
    websiteId: uuid().references(() => websites.id, { onDelete: "cascade" }),
    name: text().notNull(),
    scopes: text().array().$type<ApiKeyScope[]>().notNull(),
    keyPrefix: text().notNull(),
    /** SHA-256 hex of the full key. */
    keyHash: text().notNull().unique(),
    lastUsedAt: timestamp({ withTimezone: true }),
    expiresAt: timestamp({ withTimezone: true }),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index().on(t.userId), index().on(t.websiteId)],
);
