import { sql } from "drizzle-orm";
import {
  check,
  index,
  jsonb,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";
import { appSchema, userRoleEnum } from "./_schema";
import { users } from "./users";

/** Pending invites only: accepting or revoking one deletes its row. */
export const invites = appSchema.table(
  "invites",
  {
    id: uuid().primaryKey().defaultRandom(),
    /** SHA-256 hex of the token in the link. */
    tokenHash: text().notNull().unique(),
    /** Lower-cased. Null = the person enters their email when accepting. */
    email: text(),
    role: userRoleEnum().notNull(),
    websites: jsonb()
      .$type<{ websiteId: string; role: "admin" | "viewer" }[]>()
      .notNull(),
    /** Their rights are checked again on accept; deleting them cancels their invites. */
    invitedBy: uuid()
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    expiresAt: timestamp({ withTimezone: true }).notNull(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index().on(t.invitedBy),
    check("invites_email_lowercase", sql`${t.email} = lower(${t.email})`),
  ],
);
