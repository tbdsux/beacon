import { z } from "zod";
import { emailSchema, newPasswordSchema } from "./auth";
import { setWebsiteRoleInputSchema, USER_ROLES } from "./users";

export const INVITE_DAYS = 7;

export const createInviteInputSchema = z.object({
  /** Empty: the person enters their email when accepting. */
  email: emailSchema.or(z.literal("")),
  role: z.enum(USER_ROLES),
  websites: z
    .array(
      setWebsiteRoleInputSchema
        .pick({ websiteId: true })
        .extend({ role: z.enum(["admin", "viewer"]) }),
    )
    .max(500),
});

export type CreateInviteInput = z.input<typeof createInviteInputSchema>;

export const inviteTokenSchema = z.object({ token: z.string().max(100) });

export const acceptInviteInputSchema = inviteTokenSchema.extend({
  name: z.string().trim().min(1, "Name is required").max(100),
  /** Ignored when the invite names an email. */
  email: emailSchema,
  password: newPasswordSchema,
});
