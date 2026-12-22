import { index, integer, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { appSchema } from "./_schema";
import { users } from "./users";
import { websites } from "./websites";

/**
 * The Search Console property a website's keywords come from. Rows in ClickHouse
 * `analytics.search_stats` carry this id, so picking another property never mixes the two.
 */
export const searchConsoleLinks = appSchema.table(
  "search_console_links",
  {
    id: uuid().primaryKey().defaultRandom(),
    websiteId: uuid()
      .notNull()
      .unique()
      .references(() => websites.id, { onDelete: "cascade" }),
    /** `sc-domain:example.com` or a URL prefix like `https://example.com/`. */
    siteUrl: text().notNull(),
    lastSyncedAt: timestamp({ withTimezone: true }),
    /** Percent while a sync runs, else null. */
    progress: integer(),
    /** Set while Google's quota makes the sync wait. */
    resumeAt: timestamp({ withTimezone: true }),
    /** Why the last sync failed. */
    error: text(),
    createdBy: uuid().references(() => users.id, { onDelete: "set null" }),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index().on(t.createdBy)],
);
