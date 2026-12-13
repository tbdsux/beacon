import {
  bigint,
  boolean,
  index,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";
import { appSchema } from "./_schema";
import { users } from "./users";

/** WebAuthn credentials, shaped like `@tbdhdev/auth-passkey`'s `Passkey` so rows pass to it as they are. */
export const passkeys = appSchema.table(
  "passkeys",
  {
    id: uuid().primaryKey(),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    name: text().notNull(),
    /** base64url credential id. */
    credentialID: text("credential_id").notNull().unique(),
    /** base64url COSE key. */
    publicKey: text().notNull(),
    // The sign count is a uint32, past integer's range.
    counter: bigint({ mode: "number" }).notNull(),
    deviceType: text().$type<"singleDevice" | "multiDevice">().notNull(),
    backedUp: boolean().notNull(),
    transports: text().notNull(),
    aaguid: text().notNull(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index().on(t.userId)],
);
