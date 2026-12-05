import { funnelStepSchema } from "@beacon/shared";
import { z } from "zod";

export const funnelInputSchema = z.object({
  id: z.uuid().optional(),
  websiteId: z.uuid(),
  name: z.string().trim().min(1, "Name is required").max(100),
  steps: z.array(funnelStepSchema).min(2, "Add at least two steps").max(8),
  windowSeconds: z
    .number()
    .int()
    .min(60)
    .max(30 * 86_400),
});
