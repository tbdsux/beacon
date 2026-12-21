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

export const filterSchema = z.object({
  op: z.enum(FILTER_OPERATORS),
  values: z.array(z.string().min(1).max(500)).min(1).max(20),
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
