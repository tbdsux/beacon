import { sql } from "drizzle-orm";
import { boolean, index, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { appSchema } from "./_schema";
import { users } from "./users";

const emptyTextArray = sql`'{}'::text[]`;

export const websites = appSchema.table(
  "websites",
  {
    id: uuid().primaryKey().defaultRandom(),
    ownerId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    name: text().notNull(),
    domain: text().notNull(),
    allowedHostnames: text().array().notNull().default(emptyTextArray),
    excludedPaths: text().array().notNull().default(emptyTextArray),
    excludedIps: text().array().notNull().default(emptyTextArray),
    timezone: text().notNull().default("UTC"),
    trackOutbound: boolean().notNull().default(false),
    trackDownloads: boolean().notNull().default(false),
    trackWebVitals: boolean().notNull().default(false),
    trackNotFound: boolean().notNull().default(false),
    trackForms: boolean().notNull().default(false),
    trackErrors: boolean().notNull().default(false),
    respectDnt: boolean().notNull().default(false),
    excludeDatacenters: boolean().notNull().default(false),
    publicShareId: text().unique(),
    publicSharePasswordHash: text(),
    isActive: boolean().notNull().default(true),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index().on(t.ownerId)],
);
