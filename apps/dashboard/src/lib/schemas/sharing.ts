import { z } from "zod";

/** Carries an embed's access token: always for an open link, and where browsers refuse the cookie. */
export const SHARE_TOKEN_HEADER = "x-beacon-share";

export const shareGetInputSchema = z.object({
  shareId: z.string().min(1).max(64),
  /** The page is shown in an iframe, where the usual cookie doesn't work. */
  embed: z.boolean().default(false),
});

export const shareUnlockInputSchema = shareGetInputSchema.extend({
  password: z.string().min(1).max(200),
});

export const sharingInputSchema = z.object({
  websiteId: z.uuid(),
  enabled: z.boolean(),
  /** undefined keeps the current password, "" removes it, anything else replaces it. */
  password: z.union([z.literal(""), z.string().min(6).max(200)]).optional(),
});
