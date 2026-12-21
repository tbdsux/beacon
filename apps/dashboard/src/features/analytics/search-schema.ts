import type { Filter } from "@beacon/shared";
import { z } from "zod";
import {
  filterFieldSchema,
  filterSchema,
  filtersSchema,
} from "@/lib/schemas/analytics";
import { RANGE_PRESETS } from "./date-range";

// Links saved before filter operators held a bare value: `{"country":"US"}`.
const legacyFilter = z
  .string()
  .min(1)
  .transform((value): Filter => ({ op: "is", values: [value] }));

/** URL search params backing AnalyticsFilterProvider. */
export const analyticsSearchSchema = z.object({
  range: z
    .enum(Object.keys(RANGE_PRESETS) as [keyof typeof RANGE_PRESETS])
    .catch("7d")
    .default("7d"),
  from: z.iso.date().optional().catch(undefined),
  to: z.iso.date().optional().catch(undefined),
  compare: z.boolean().catch(false).default(false),
  filters: z
    .partialRecord(filterFieldSchema, filterSchema.or(legacyFilter))
    .pipe(filtersSchema)
    .catch({})
    .default({}),
});
