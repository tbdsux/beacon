import { z } from "zod";
import { filtersSchema } from "./analytics";

export const segmentInputSchema = z.object({
  id: z.uuid().optional(),
  websiteId: z.uuid(),
  name: z.string().trim().min(1, "Name is required").max(100),
  filters: filtersSchema.refine(
    (filters) => Object.keys(filters).length > 0,
    "Add at least one filter",
  ),
});
