import { FILTER_KEYS } from "@beacon/shared";
import { z } from "zod";
import { RANGE_PRESETS } from "./date-range";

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
    .partialRecord(z.enum(FILTER_KEYS), z.string())
    .catch({})
    .default({}),
});
