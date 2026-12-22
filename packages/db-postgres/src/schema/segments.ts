import type { Filters } from "@beacon/shared";
import { index, jsonb, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { appSchema } from "./_schema";
import { websites } from "./websites";

export const segments = appSchema.table(
  "segments",
  {
    id: uuid().primaryKey().defaultRandom(),
    websiteId: uuid()
      .notNull()
      .references(() => websites.id, { onDelete: "cascade" }),
    name: text().notNull(),
    /** May hold keys a later version dropped: read it with the dashboard's `readFilters`. */
    filters: jsonb().$type<Filters>().notNull(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index().on(t.websiteId)],
);
