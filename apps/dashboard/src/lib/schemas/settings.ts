import { SMTP_SECURITY } from "@beacon/shared";
import { z } from "zod";

// One URL segment under INGEST_PREFIX; neutral names dodge ad-blocker lists.
const pathSegment = z
  .string()
  .trim()
  .regex(
    /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,63}$/,
    "Letters, digits, dot, dash or underscore",
  );

export const settingsInputSchema = z
  .object({
    instanceName: z.string().trim().min(1, "Name is required").max(100),
    trackerScriptName: pathSegment,
    ingestEventPath: pathSegment,
    acceptPreviousPaths: z.boolean(),
    saltRotationMode: z.enum(["monthly", "daily"]),
    /** 0 keeps analytics forever. Coerced so the form can submit its text input as-is. */
    dataRetentionDays: z.coerce
      .number<string | number>()
      .int()
      .min(0)
      .max(3650),
  })
  .refine((v) => v.trackerScriptName !== v.ingestEventPath, {
    message: "Script and event path must differ",
    path: ["ingestEventPath"],
  });

export type SettingsInput = z.input<typeof settingsInputSchema>;

export const emailSettingsInputSchema = z
  .object({
    /** Empty turns email off. */
    smtpHost: z
      .string()
      .trim()
      .max(253)
      .regex(/^[a-zA-Z0-9.-]*$/, "Enter a hostname like smtp.example.com"),
    smtpPort: z.coerce.number<string | number>().int().min(1).max(65535),
    smtpSecurity: z.enum(SMTP_SECURITY),
    smtpUser: z.string().trim().max(320),
    /** Empty keeps the saved password. */
    smtpPassword: z.string().max(500),
    mailFrom: z
      .string()
      .trim()
      .max(320)
      .regex(/^[^\r\n]*$/, "Use a single line"),
  })
  .refine((v) => !v.smtpHost || v.mailFrom.includes("@"), {
    message: 'Enter a sender like "Beacon <alerts@example.com>"',
    path: ["mailFrom"],
  });

export type EmailSettingsInput = z.input<typeof emailSettingsInputSchema>;

export const googleSettingsInputSchema = z.object({
  /** Empty turns Google off. */
  googleClientId: z
    .string()
    .trim()
    .max(300)
    .regex(
      /^([\w.-]+\.apps\.googleusercontent\.com)?$/,
      "Enter a client ID ending in .apps.googleusercontent.com",
    ),
  /** Empty keeps the saved secret. */
  googleClientSecret: z.string().trim().max(500),
});

export type GoogleSettingsInput = z.input<typeof googleSettingsInputSchema>;
