import { GOOGLE_SERVICES, webhookUrlIssue } from "@beacon/shared";
import { z } from "zod";

/** Nginx allows the same for the upload route (infra/nginx/templates/beacon-locations.inc.template). */
export const MAX_UPLOAD_BYTES = 200 * 1024 * 1024;

export const googleServiceInputSchema = z.object({
  websiteId: z.uuid(),
  service: z.enum(GOOGLE_SERVICES),
});

export const importIdSchema = z.object({ importId: z.uuid() });

const umamiSchema = z.object({
  url: z.string().trim().pipe(z.url("Enter a valid URL").max(500)),
  umamiWebsiteId: z.string().trim().pipe(z.uuid("Enter the website's ID")),
  apiKey: z.string().trim().min(1, "Enter an API key").max(500),
});

/** The server repeats the address check (server/routers/imports/create.ts). */
export const umamiFormSchema = umamiSchema.superRefine(({ url }, ctx) => {
  const issue = webhookUrlIssue(url, "Umami");

  if (issue) {
    ctx.addIssue({ code: "custom", message: issue, path: ["url"] });
  }
});

export const importInputSchema = z.discriminatedUnion("source", [
  z.object({
    source: z.literal("ga4"),
    websiteId: z.uuid(),
    propertyId: z.string().regex(/^\d{1,20}$/, "Pick a property"),
  }),
  umamiSchema.extend({
    source: z.literal("umami"),
    websiteId: z.uuid(),
  }),
]);

/** A property as Search Console names it: `sc-domain:example.com` or a URL prefix. */
export const searchPropertySchema = z.object({
  websiteId: z.uuid(),
  siteUrl: z.string().min(1, "Pick a property").max(2000),
});
