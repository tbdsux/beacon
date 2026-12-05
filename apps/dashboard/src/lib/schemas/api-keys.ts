import { API_KEY_SCOPES } from "@beacon/shared";
import { z } from "zod";

export const API_KEY_EXPIRY = {
  "30d": 30,
  "90d": 90,
  "1y": 365,
  never: null,
} as const;

export const createApiKeyInputSchema = z.object({
  name: z.string().trim().min(1, "Name is required").max(100),
  /** "" = every website the key owner can access. */
  websiteId: z.union([z.uuid(), z.literal("")]),
  scopes: z.array(z.enum(API_KEY_SCOPES)).min(1, "Pick at least one scope"),
  expiresIn: z.enum(
    Object.keys(API_KEY_EXPIRY) as [keyof typeof API_KEY_EXPIRY],
  ),
});
