import { SMTP_SECURITY } from "@beacon/shared";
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
