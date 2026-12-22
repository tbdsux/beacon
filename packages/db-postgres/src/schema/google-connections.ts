import {
  boolean,
  index,
  text,
  timestamp,
  unique,
  uuid,
} from "drizzle-orm/pg-core";
import { appSchema, googleServiceEnum } from "./_schema";
import { users } from "./users";
import { websites } from "./websites";

/** Read-only access to one Google service for one website, granted by a person's Google account. */
export const googleConnections = appSchema.table(
  "google_connections",
  {
    id: uuid().primaryKey().defaultRandom(),
    websiteId: uuid()
      .notNull()
      .references(() => websites.id, { onDelete: "cascade" }),
    service: googleServiceEnum().notNull(),
    /** Encrypted with AUTH_SECRET (see @beacon/shared/server). */
    refreshTokenEncrypted: text().notNull(),
    /** Google refused the refresh token, so someone has to connect again. */
    needsReconnect: boolean().notNull().default(false),
    createdBy: uuid().references(() => users.id, { onDelete: "set null" }),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [unique().on(t.websiteId, t.service), index().on(t.createdBy)],
);
