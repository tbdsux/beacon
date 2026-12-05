import { sql } from "drizzle-orm";
import { boolean, check, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { appSchema, userRoleEnum } from "./_schema";

export const users = appSchema.table(
  "users",
  {
    id: uuid().primaryKey().defaultRandom(),
    /** Always stored lower-cased. */
    email: text().notNull().unique(),
    name: text().notNull(),
    passwordHash: text().notNull(),
    role: userRoleEnum().notNull().default("viewer"),
    totpEnabled: boolean().notNull().default(false),
    totpSecretEncrypted: text(),
    backupCodesHash: text()
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp({ withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [check("users_email_lowercase", sql`${t.email} = lower(${t.email})`)],
);
