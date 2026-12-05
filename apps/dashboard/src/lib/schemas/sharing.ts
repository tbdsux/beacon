import { z } from "zod";

export const sharingInputSchema = z.object({
  websiteId: z.uuid(),
  enabled: z.boolean(),
  /** undefined keeps the current password, "" removes it, anything else replaces it. */
  password: z.union([z.literal(""), z.string().min(6).max(200)]).optional(),
});
