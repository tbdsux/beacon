import { funnelStepSchema } from "@beacon/shared";
import { z } from "zod";

export const goalFormSchema = funnelStepSchema.extend({
  name: z.string().trim().min(1, "Name is required").max(100),
});

export const goalInputSchema = goalFormSchema.extend({
  id: z.uuid().optional(),
  websiteId: z.uuid(),
});
