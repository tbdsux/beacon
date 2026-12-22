import { sql } from "drizzle-orm";
import { boolean, check, integer, text, timestamp } from "drizzle-orm/pg-core";
import { appSchema, saltRotationModeEnum, smtpSecurityEnum } from "./_schema";

export const systemSettings = appSchema.table(
  "system_settings",
  {
    id: integer().primaryKey().default(1),
    setupCompleted: boolean().notNull().default(false),
    instanceName: text().notNull().default("Beacon"),
    /** 0 keeps analytics forever. */
    dataRetentionDays: integer().notNull().default(0),
    saltRotationMode: saltRotationModeEnum().notNull().default("monthly"),
    trackerScriptName: text().notNull().default("s.js"),
    ingestEventPath: text().notNull().default("e"),
    previousTrackerScriptName: text(),
    previousIngestEventPath: text(),
    acceptPreviousPaths: boolean().notNull().default(true),
    /** Email (digests, alerts) is off while smtpHost or mailFrom is null. */
    smtpHost: text(),
    smtpPort: integer().notNull().default(587),
    smtpSecurity: smtpSecurityEnum().notNull().default("starttls"),
    smtpUser: text(),
    /** Encrypted with AUTH_SECRET (see @beacon/shared/server). */
    smtpPasswordEncrypted: text(),
    mailFrom: text(),
    /** This instance's own Google OAuth client, for imports and Search Console. */
    googleClientId: text(),
    /** Encrypted like smtpPasswordEncrypted. */
    googleClientSecretEncrypted: text(),
    updatedAt: timestamp({ withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [
    check("system_settings_singleton", sql`${t.id} = 1`),
    check(
      "system_settings_data_retention_days_nonnegative",
      sql`${t.dataRetentionDays} >= 0`,
    ),
    check(
      "system_settings_smtp_port_range",
      sql`${t.smtpPort} BETWEEN 1 AND 65535`,
    ),
    // Ingest splices these into tracker.js and its routes; same rule as the dashboard's pathSegment.
    check(
      "system_settings_tracker_paths_valid",
      sql`${t.trackerScriptName} ~ '^[a-zA-Z0-9][a-zA-Z0-9._-]{0,63}$' AND ${t.ingestEventPath} ~ '^[a-zA-Z0-9][a-zA-Z0-9._-]{0,63}$' AND ${t.previousTrackerScriptName} ~ '^[a-zA-Z0-9][a-zA-Z0-9._-]{0,63}$' AND ${t.previousIngestEventPath} ~ '^[a-zA-Z0-9][a-zA-Z0-9._-]{0,63}$'`,
    ),
  ],
);
