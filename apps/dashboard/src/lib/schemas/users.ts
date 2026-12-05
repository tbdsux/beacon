import { z } from "zod";
import { emailSchema, newPasswordSchema } from "./auth";

export const USER_ROLES = ["superadmin", "admin", "viewer"] as const;

export const userInputSchema = z.object({
  name: z.string().trim().min(1, "Name is required").max(100),
  email: emailSchema,
  role: z.enum(USER_ROLES),
  /** Required on create; empty on update keeps the current password. */
  password: newPasswordSchema.or(z.literal("")),
});

export type UserInput = z.input<typeof userInputSchema>;

export const createUserInputSchema = userInputSchema.extend({
  password: newPasswordSchema,
});

export const updateUserInputSchema = userInputSchema.extend({ id: z.uuid() });

export const setWebsiteRoleInputSchema = z.object({
  userId: z.uuid(),
  websiteId: z.uuid(),
  /** null removes the membership. */
  role: z.enum(["admin", "viewer"]).nullable(),
});
