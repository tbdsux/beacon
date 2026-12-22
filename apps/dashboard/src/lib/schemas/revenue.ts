import { currencySchema, REVENUE_METRIC_TYPES } from "@beacon/shared";
import { z } from "zod";
import { rangeInputSchema } from "./analytics";

export const revenueBreakdownInputSchema = rangeInputSchema.and(
  z.object({
    type: z.enum(REVENUE_METRIC_TYPES),
    currency: currencySchema,
    limit: z.number().int().min(1).max(100).default(10),
  }),
);
