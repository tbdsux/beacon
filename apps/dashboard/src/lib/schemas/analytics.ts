import { FILTER_KEYS, METRIC_TYPES } from "@beacon/shared";
import { z } from "zod";

const MAX_RANGE_MS = 400 * 86_400_000;

export const filtersSchema = z.partialRecord(
  z.enum(FILTER_KEYS),
  z.string().max(500),
);

/** Adds the `from < to` and maximum-span checks to any schema with ISO `from`/`to`. */
export const boundedRange = <T extends z.ZodType<{ from: string; to: string }>>(
  schema: T,
) =>
  schema
    .refine(
      (v) => Date.parse(v.to) > Date.parse(v.from),
      "Range end must be after start",
    )
    .refine(
      (v) => Date.parse(v.to) - Date.parse(v.from) <= MAX_RANGE_MS,
      "Range is too long",
    );

export const rangeInputSchema = boundedRange(
  z.object({
    websiteId: z.uuid(),
    from: z.iso.datetime(),
    to: z.iso.datetime(),
    filters: filtersSchema.default({}),
  }),
);

export const metricInputSchema = rangeInputSchema.and(
  z.object({
    type: z.enum(METRIC_TYPES),
    limit: z.number().int().min(1).max(100).default(10),
  }),
);

export const eventPropsInputSchema = rangeInputSchema.and(
  z.object({ eventName: z.string().min(1).max(100) }),
);
