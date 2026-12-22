import { GOOGLE_SERVICES } from "@beacon/shared";
import { z } from "zod";

export const googleServiceInputSchema = z.object({
  websiteId: z.uuid(),
  service: z.enum(GOOGLE_SERVICES),
});
