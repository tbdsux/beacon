import type { FunnelStep } from "@beacon/shared";
import { index, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { appSchema } from "./_schema";
import { websites } from "./websites";

export const goals = appSchema.table(
  "goals",
  {
    id: uuid().primaryKey().defaultRandom(),
    websiteId: uuid()
      .notNull()
      .references(() => websites.id, { onDelete: "cascade" }),
    name: text().notNull(),
    /** Matched like a funnel step: a path (trailing `*` = prefix) or an event name. */
    type: text().$type<FunnelStep["type"]>().notNull(),
    value: text().notNull(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index().on(t.websiteId)],
);
