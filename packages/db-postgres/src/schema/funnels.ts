import type { FunnelStep } from "@beacon/shared";
import { sql } from "drizzle-orm";
import {
  check,
  index,
  integer,
  jsonb,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";
import { appSchema } from "./_schema";
import { websites } from "./websites";

export const funnels = appSchema.table(
  "funnels",
  {
    id: uuid().primaryKey().defaultRandom(),
    websiteId: uuid()
      .notNull()
      .references(() => websites.id, { onDelete: "cascade" }),
    name: text().notNull(),
    steps: jsonb().$type<FunnelStep[]>().notNull(),
    windowSeconds: integer().notNull().default(86_400),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index().on(t.websiteId),
    check("funnels_window_seconds_positive", sql`${t.windowSeconds} > 0`),
  ],
);
