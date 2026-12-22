import { z } from "zod";
import { boundedRange } from "./analytics";

export const searchRangeSchema = boundedRange(
  z.object({
    websiteId: z.uuid(),
    from: z.iso.datetime(),
    to: z.iso.datetime(),
  }),
);

export const searchRowsSchema = searchRangeSchema.and(
  z.object({
    by: z.enum(["query", "page"]),
    /** The page to list queries for, or the query to list pages for. */
    within: z.string().max(5000).optional(),
    limit: z.number().int().min(1).max(1000).default(100),
  }),
);
