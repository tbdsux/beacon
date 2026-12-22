import type { ImportConfig } from "@beacon/shared";
import { sql } from "drizzle-orm";
import {
  bigint,
  check,
  date,
  index,
  integer,
  jsonb,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { appSchema, importSourceEnum, importStatusEnum } from "./_schema";
import { users } from "./users";
import { websites } from "./websites";

/** History brought in from another tool. Its rows are in ClickHouse `analytics.imported_stats`. */
export const imports = appSchema.table(
  "imports",
  {
    id: uuid().primaryKey().defaultRandom(),
    websiteId: uuid()
      .notNull()
      .references(() => websites.id, { onDelete: "cascade" }),
    source: importSourceEnum().notNull(),
    /** What was imported: a property name, a file name or a host. */
    label: text().notNull(),
    config: jsonb().$type<ImportConfig>().notNull().default({}),
    /** The Umami API key, encrypted with AUTH_SECRET; cleared when the import completes. */
    secretEncrypted: text(),
    status: importStatusEnum().notNull().default("pending"),
    /** Steps finished. A retry removes rows of later steps and continues here. */
    cursor: integer().notNull().default(0),
    /** Percent, for the UI. */
    progress: integer().notNull().default(0),
    /** Set while the source's quota makes the import wait. */
    resumeAt: timestamp({ withTimezone: true }),
    /** Why the import failed, written for the person who started it. */
    error: text(),
    rowsImported: bigint({ mode: "number" }).notNull().default(0),
    rowsSkipped: bigint({ mode: "number" }).notNull().default(0),
    /** The first few skipped rows and any gaps in the source's data. */
    issues: text()
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    /**
     * First and last day: the ones asked for while it runs, the ones with data once completed, null
     * when retention has deleted them all.
     */
    startDate: date(),
    endDate: date(),
    createdBy: uuid().references(() => users.id, { onDelete: "set null" }),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    startedAt: timestamp({ withTimezone: true }),
    finishedAt: timestamp({ withTimezone: true }),
  },
  (t) => [
    index().on(t.websiteId, t.createdAt),
    index().on(t.createdBy),
    uniqueIndex("imports_one_active_per_website")
      .on(t.websiteId)
      .where(sql`${t.status} IN ('pending', 'running')`),
    check("imports_progress_range", sql`${t.progress} BETWEEN 0 AND 100`),
  ],
);
