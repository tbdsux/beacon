import {
  FILTER_KEYS,
  FILTER_OPERATORS,
  METRIC_TYPES,
  PROP_FILTER_PREFIX,
} from "@beacon/shared";
import { z } from "zod";

const MAX_RANGE_MS = 400 * 86_400_000;
export const MAX_FILTERS = 20;

/** A dimension, or `prop:<name>` for a custom event property (ingest keeps names to 50 characters). */
export const filterFieldSchema = z.union([
  z.enum(FILTER_KEYS),
  z.templateLiteral([PROP_FILTER_PREFIX, z.string().min(1).max(100)]),
]);

/**
 * Ingest clips each field to 500 code points, a referrer URL joins two of them, and a code point
 * outside the BMP (an emoji) is two UTF-16 units: 2,000 fits any value a breakdown row shows.
 */
export const MAX_FILTER_VALUE = 2000;

export const filterSchema = z.object({
  op: z.enum(FILTER_OPERATORS),
  values: z.array(z.string().min(1).max(MAX_FILTER_VALUE)).min(1).max(20),
});

export const filtersSchema = z
  .partialRecord(filterFieldSchema, filterSchema)
  .refine(
    (filters) => Object.keys(filters).length <= MAX_FILTERS,
    `Use at most ${MAX_FILTERS} filters`,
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
      "Range is too long: use at most 400 days",
    );

export const rangeInputSchema = boundedRange(
  z.object({
    websiteId: z.uuid(),
    from: z.iso.datetime(),
    to: z.iso.datetime(),
    filters: filtersSchema.default({}),
    /** Add imported history. Off by default, so only views that say so include it. */
    imported: z.boolean().default(false),
  }),
);

export const metricInputSchema = rangeInputSchema.and(
  z.object({
    type: z.enum(METRIC_TYPES),
    limit: z.number().int().min(1).max(100).default(10),
    /** Adds each row's conversions for this goal. Members only. */
    goalId: z.uuid().optional(),
  }),
);

export const eventNameSchema = z.string().min(1).max(100);

export const eventPropsInputSchema = rangeInputSchema.and(
  z.object({ eventName: eventNameSchema }),
);

/** A page path, as the filters take it. */
export const pagePathSchema = z.string().min(1).max(MAX_FILTER_VALUE);

export const pageJourneyInputSchema = rangeInputSchema.and(
  z.object({ page: pagePathSchema }),
);

export const RETENTION_PERIODS = ["day", "week", "month"] as const;

export const retentionInputSchema = rangeInputSchema.and(
  z.object({ period: z.enum(RETENTION_PERIODS) }),
);
