import { z } from "zod";

/** Matches the dashboard's analytics range cap. */
const MAX_EXPORT_RANGE_MS = 400 * 86_400_000;

export const exportJobs = {
  "export-website-report": z
    .object({
      websiteId: z.uuid(),
      userId: z.uuid(),
      from: z.iso.datetime(),
      to: z.iso.datetime(),
      format: z.enum(["csv", "json"]),
    })
    .refine(
      (v) => Date.parse(v.to) > Date.parse(v.from),
      "Range end must be after start",
    )
    .refine(
      (v) => Date.parse(v.to) - Date.parse(v.from) <= MAX_EXPORT_RANGE_MS,
      "Range is too long",
    ),
};
