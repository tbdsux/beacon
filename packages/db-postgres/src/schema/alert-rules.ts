import type { AlertConfig } from "@beacon/shared";
import { boolean, index, jsonb, timestamp, uuid } from "drizzle-orm/pg-core";
import { alertChannelEnum, alertTypeEnum, appSchema } from "./_schema";
import { goals } from "./goals";
import { websites } from "./websites";

export const alertRules = appSchema.table(
  "alert_rules",
  {
    id: uuid().primaryKey().defaultRandom(),
    websiteId: uuid()
      .notNull()
      .references(() => websites.id, { onDelete: "cascade" }),
    type: alertTypeEnum().notNull(),
    channel: alertChannelEnum().notNull(),
    /** Goal metrics only. A rule cannot outlive its goal. */
    goalId: uuid().references(() => goals.id, { onDelete: "cascade" }),
    config: jsonb().$type<AlertConfig>().notNull(),
    isActive: boolean().notNull().default(true),
    lastTriggeredAt: timestamp({ withTimezone: true }),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index().on(t.websiteId), index().on(t.goalId)],
);
