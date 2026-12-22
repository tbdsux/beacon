import { GOOGLE_SERVICES, IMPORT_SOURCES, SMTP_SECURITY } from "@beacon/shared";
import { pgSchema } from "drizzle-orm/pg-core";

export const appSchema = pgSchema("app");

export const userRoleEnum = appSchema.enum("user_role", [
  "superadmin",
  "admin",
  "viewer",
]);

export const memberRoleEnum = appSchema.enum("member_role", [
  "admin",
  "viewer",
]);

export const saltRotationModeEnum = appSchema.enum("salt_rotation_mode", [
  "monthly",
  "daily",
]);

export const alertTypeEnum = appSchema.enum("alert_type", [
  "digest",
  "spike",
  "zero_traffic",
  "vitals_regression",
  "metric",
]);

export const smtpSecurityEnum = appSchema.enum("smtp_security", SMTP_SECURITY);

export const alertChannelEnum = appSchema.enum("alert_channel", [
  "email",
  "webhook",
]);

export const googleServiceEnum = appSchema.enum(
  "google_service",
  GOOGLE_SERVICES,
);

export const importSourceEnum = appSchema.enum("import_source", IMPORT_SOURCES);

export const importStatusEnum = appSchema.enum("import_status", [
  "pending",
  "running",
  "completed",
  "failed",
]);
