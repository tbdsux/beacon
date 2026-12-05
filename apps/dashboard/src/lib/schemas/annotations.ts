import { z } from "zod";

export const annotationInputSchema = z.object({
  websiteId: z.uuid(),
  title: z.string().trim().min(1, "Title is required").max(200),
  description: z.string().trim().max(2000).optional(),
  category: z.string().trim().min(1).max(50).default("deploy"),
  occurredAt: z.iso.datetime({ offset: true }).optional(),
});
