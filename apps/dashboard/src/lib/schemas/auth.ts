import { z } from "zod";

export const emailSchema = z
  .email("Enter a valid email")
  .max(320)
  .transform((v) => v.trim().toLowerCase());
export const newPasswordSchema = z
  .string()
  .min(10, "Use at least 10 characters")
  .max(200);

export const loginInputSchema = z.object({
  email: emailSchema,
  password: z.string().min(1, "Password is required").max(200),
  /** Empty until the server answers `totp_required`. Trimmed: a pasted backup code is 19 chars. */
  totpCode: z.string().trim().max(32),
});

export const setupAdminInputSchema = z.object({
  instanceName: z.string().trim().min(1).max(100),
  name: z.string().trim().min(1, "Name is required").max(100),
  email: emailSchema,
  password: newPasswordSchema,
});

export const changePasswordInputSchema = z.object({
  currentPassword: z.string().min(1).max(200),
  newPassword: newPasswordSchema,
});

export const updateProfileInputSchema = z.object({
  name: z.string().trim().min(1, "Name is required").max(100),
  email: emailSchema,
  /** Only checked when the email changes. */
  currentPassword: z.string().max(200),
});

export const totpCodeInputSchema = z.object({
  code: z
    .string()
    .trim()
    .regex(/^\d{6}$/, "Enter the 6-digit code"),
});

export const passwordConfirmInputSchema = z.object({
  password: z.string().min(1, "Password is required").max(200),
});

export const totpEnableInputSchema = totpCodeInputSchema.extend(
  passwordConfirmInputSchema.shape,
);

const passkeyChallengeSchema = z.string().regex(/^[\w-]{16,128}$/);
const base64urlSchema = z.string().max(16_384);
const credentialIdSchema = z.string().max(1024);

export const passkeyNameSchema = z
  .string()
  .trim()
  .min(1, "Name is required")
  .max(100);

/** The account card's form: the password unlocks registration, the name labels the passkey. */
export const passkeyAddInputSchema = passwordConfirmInputSchema.extend({
  name: passkeyNameSchema,
});

/** `credential.toJSON()` of `navigator.credentials.create()`, with the challenge it answers. */
export const passkeyRegisterInputSchema = z.object({
  name: passkeyNameSchema,
  challenge: passkeyChallengeSchema,
  response: z.object({
    id: credentialIdSchema,
    type: z.string().max(32),
    response: z.object({
      clientDataJSON: base64urlSchema,
      attestationObject: base64urlSchema,
      transports: z.array(z.string().max(32)).max(16).optional(),
    }),
  }),
});

/** `credential.toJSON()` of `navigator.credentials.get()`, with the challenge it answers. */
export const passkeyLoginInputSchema = z.object({
  challenge: passkeyChallengeSchema,
  response: z.object({
    id: credentialIdSchema,
    type: z.string().max(32),
    response: z.object({
      clientDataJSON: base64urlSchema,
      authenticatorData: base64urlSchema,
      signature: base64urlSchema,
      userHandle: credentialIdSchema.nullish(),
    }),
  }),
});
