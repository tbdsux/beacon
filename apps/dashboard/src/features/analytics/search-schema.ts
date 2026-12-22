import type { Filter, Filters } from "@beacon/shared";
import { z } from "zod";
import {
  filterFieldSchema,
  filterSchema,
  MAX_FILTERS,
} from "@/lib/schemas/analytics";
import { RANGE_PRESETS } from "./date-range";

// Links saved before filter operators held a bare value: `{"country":"US"}`.
const legacyFilter = z
  .string()
  .min(1)
  .transform((value): Filter => ({ op: "is", values: [value] }));

const urlFilter = filterSchema.or(legacyFilter);

/** Keeps each filter that parses, up to the limit, so one bad entry does not drop the rest. Also reads saved segments. */
export function readFilters(raw: Record<string, unknown>): Filters {
  const filters: Filters = {};
  let count = 0;

  for (const [key, value] of Object.entries(raw)) {
    const field = filterFieldSchema.safeParse(key);
    const filter = urlFilter.safeParse(value);

    if (field.success && filter.success && count < MAX_FILTERS) {
      filters[field.data] = filter.data;
      count++;
    }
  }

  return filters;
}

/** URL search params backing AnalyticsFilterProvider. */
export const analyticsSearchSchema = z.object({
  range: z
    .enum(Object.keys(RANGE_PRESETS) as [keyof typeof RANGE_PRESETS])
    .catch("7d")
    .default("7d"),
  from: z.iso.date().optional().catch(undefined),
  to: z.iso.date().optional().catch(undefined),
  compare: z.boolean().catch(false).default(false),
  imported: z.boolean().catch(true).default(true),
  filters: z
    .record(z.string(), z.unknown())
    .catch({})
    .default({})
    .transform(readFilters),
  /** Goal whose conversions the breakdowns show. */
  goal: z.uuid().optional().catch(undefined),
});
