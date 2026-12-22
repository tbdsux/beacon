import { z } from "zod";

const HOST_RE = /^(?=.{1,253}$)([a-z0-9-]+\.)*[a-z0-9-]+$/;

/**
 * Accepts pasted URLs ("https://www.example.com:8443/x") and keeps only the host. The port is
 * dropped because ingest compares port-less hostnames.
 */
const hostSchema = z
  .string()
  .trim()
  .toLowerCase()
  .transform((v) =>
    v
      .replace(/^[a-z]+:\/\//, "")
      .replace(/[/?#].*$/, "")
      .replace(/:\d+$/, ""),
  )
  .pipe(z.string().regex(HOST_RE, "Enter a hostname like example.com"));

function isTimeZone(tz: string): boolean {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz });

    return true;
  } catch {
    return false;
  }
}

const ipOrCidr = z.union([z.ipv4(), z.ipv6(), z.cidrv4(), z.cidrv6()], {
  error: "Enter an IP or CIDR range",
});

/**
 * One entry per line from the list editor: blank lines are dropped before validation, and a bad
 * entry is reported on the list itself (not `list[i]`) so the editor can show and clear it.
 */
export function lineList(item: z.ZodType<string, string>) {
  return z
    .array(z.string())
    .transform((lines, ctx) => {
      const values: string[] = [];

      for (const line of lines.map((v) => v.trim()).filter(Boolean)) {
        const result = item.safeParse(line);

        if (!result.success) {
          ctx.issues.push({
            code: "custom",
            input: line,
            message: `${line}: ${result.error.issues[0]?.message ?? "Invalid"}`,
          });

          return z.NEVER;
        }

        values.push(result.data);
      }

      return values;
    })
    .pipe(z.array(z.string()).max(50));
}

export const websiteInputSchema = z.object({
  name: z.string().trim().min(1, "Name is required").max(100),
  // "www." is dropped so the default allowlist covers the apex and every subdomain.
  domain: hostSchema.transform((v) => v.replace(/^www\./, "")),
  timezone: z.string().refine(isTimeZone, "Unknown timezone"),
  allowedHostnames: lineList(hostSchema),
  excludedPaths: lineList(
    z.string().startsWith("/", "Paths start with /").max(500),
  ),
  excludedIps: lineList(ipOrCidr),
  trackOutbound: z.boolean(),
  trackDownloads: z.boolean(),
  trackWebVitals: z.boolean(),
  trackNotFound: z.boolean(),
  trackForms: z.boolean(),
  trackErrors: z.boolean(),
  respectDnt: z.boolean(),
  excludeDatacenters: z.boolean(),
  isActive: z.boolean(),
});

export type WebsiteInput = z.input<typeof websiteInputSchema>;

export const websiteUpdateInputSchema = websiteInputSchema.extend({
  id: z.uuid(),
});

export const websiteIdSchema = z.object({ websiteId: z.uuid() });

export const defaultWebsiteInput: WebsiteInput = {
  name: "",
  domain: "",
  timezone: "UTC",
  allowedHostnames: [],
  excludedPaths: [],
  excludedIps: [],
  trackOutbound: true,
  trackDownloads: true,
  trackWebVitals: false,
  trackNotFound: false,
  trackForms: false,
  trackErrors: false,
  respectDnt: false,
  excludeDatacenters: false,
  isActive: true,
};
