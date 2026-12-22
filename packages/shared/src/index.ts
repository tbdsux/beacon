import { z } from "zod";
import {
  ALERT_METRIC_KEYS,
  ALERT_WINDOWS,
  type AlertWindow,
} from "./alert-metrics";

export * from "./alert-metrics";

/** `analytics.events.event_type` values. Keep in sync with services/ingest/internal/ingest/event.go. */
export const EventType = {
  Pageview: 1,
  Custom: 2,
  Identify: 3,
  OutboundClick: 4,
  FileDownload: 5,
  /** Time in use and scroll depth of an earlier pageview. Not activity: leave it out of every count. */
  Engagement: 6,
  NotFound: 7,
  FormSubmit: 8,
} as const;

export type EventType = (typeof EventType)[keyof typeof EventType];

export const WEB_VITAL_METRICS = ["LCP", "INP", "CLS", "TTFB"] as const;

/** Annotations of this category are deploys: Web Vitals are compared around them. */
export const DEPLOY_CATEGORY = "deploy";

export const API_KEY_SCOPES = [
  "read:stats",
  "write:events",
  "write:annotations",
] as const;

export type ApiKeyScope = (typeof API_KEY_SCOPES)[number];

export const API_KEY_PREFIX = "bcn_";

/** tls = implicit TLS (port 465), starttls = upgrade required (587), none = plain (local relays only). */
export const SMTP_SECURITY = ["tls", "starttls", "none"] as const;

export type SmtpSecurity = (typeof SMTP_SECURITY)[number];

export const funnelStepSchema = z.object({
  type: z.enum(["pageview", "event"]),
  /** URL path (pageview, `*` suffix = prefix match) or event name. */
  value: z.string().trim().min(1, "Enter a path or event name").max(500),
});

export type FunnelStep = z.infer<typeof funnelStepSchema>;

/** ISO 4217 code, as sent in a custom event's `currency` property. */
export const currencySchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z]{3}$/, "Enter a currency code like EUR");

export const alertConfigSchema = z.object({
  /** Email recipient (channel=email) or webhook URL (channel=webhook). */
  target: z.string().min(1).max(2000),
  /** Digest schedule. */
  frequency: z.enum(["daily", "weekly"]).optional(),
  /**
   * Spike rule: alert when last-hour pageviews exceed `threshold`× the trailing 7-day hourly average.
   * Metric rule: the value to compare with, in the metric's unit (see ALERT_METRICS).
   */
  threshold: z.number().nonnegative().optional(),
  /** Webhook payload flavour. */
  format: z.enum(["generic", "discord", "slack", "telegram"]).optional(),
  /** The rest is for metric rules only. */
  metric: z.enum(ALERT_METRIC_KEYS).optional(),
  direction: z.enum(["above", "below"]).optional(),
  windowHours: z
    .number()
    .refine((hours): hours is AlertWindow => hours in ALERT_WINDOWS)
    .optional(),
  /** Revenue is never summed across currencies, so a revenue rule names one. */
  currency: currencySchema.optional(),
});

/** `filters` is validated by the dashboard, with the rest of its filter limits. */
export type AlertConfig = z.infer<typeof alertConfigSchema> & {
  filters?: Filters | undefined;
};

/** A metric rule's config; the dashboard refuses to save one without these. */
export type MetricAlertConfig = AlertConfig & {
  [K in "metric" | "direction" | "threshold" | "windowHours"]-?: NonNullable<
    AlertConfig[K]
  >;
};

export function isMetricAlertConfig(
  config: AlertConfig,
): config is MetricAlertConfig {
  return (
    config.metric !== undefined &&
    config.direction !== undefined &&
    config.threshold !== undefined &&
    config.windowHours !== undefined
  );
}

const IPV4_RE = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/;

/**
 * True for globally routable unicast addresses. Expects a valid IPv4 (dotted) or IPv6
 * (no brackets) address; anything else is treated as not public.
 */
export function isPublicIp(ip: string): boolean {
  const v4 = IPV4_RE.exec(ip)?.slice(1).map(Number);

  if (v4) {
    const [a = 0, b = 0, c = 0] = v4;

    return !(
      a === 0 ||
      a === 10 ||
      a === 127 ||
      a >= 224 ||
      (a === 100 && b >= 64 && b <= 127) ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 198 && (b === 18 || b === 19)) ||
      // IETF protocol assignments, TEST-NET-1/2/3 and the old 6to4 relay anycast.
      (a === 192 && b === 0 && (c === 0 || c === 2)) ||
      (a === 198 && b === 51 && c === 100) ||
      (a === 203 && b === 0 && c === 113) ||
      (a === 192 && b === 88 && c === 99)
    );
  }

  if (!ip.includes(":")) {
    return false;
  }

  const [first = 0, second = 0] = ip
    .split(":", 2)
    .map((group) => Number.parseInt(group || "0", 16));

  // Global unicast is 2000::/3; this also rejects ::, ::1, mapped/NAT64 IPv4, fe80::/10, fc00::/7,
  // ff00::/8. 6to4 (2002::/16) and Teredo (2001::/32) embed an IPv4 address; 2001:db8::/32 is documentation.
  return (
    first >= 0x2000 &&
    first <= 0x3fff &&
    first !== 0x2002 &&
    !(first === 0x2001 && (second === 0 || second === 0xdb8))
  );
}

/** Why the worker must not call this user-entered URL, or null when it is acceptable. */
export function webhookUrlIssue(
  target: string,
  kind = "Webhook",
): string | null {
  let url: URL;

  try {
    url = new URL(target);
  } catch {
    return "Enter a valid URL";
  }

  if (url.protocol !== "https:") {
    return `${kind} URLs must use https://`;
  }

  if (url.username || url.password) {
    return "Remove the username and password from the URL";
  }

  // URL already canonicalizes IPv4 forms like 2130706433 or 0x7f.1 to dotted decimal.
  const host = url.hostname.toLowerCase().replace(/\.+$/, "");
  const ip = host.startsWith("[") ? host.slice(1, -1) : host;

  if (IPV4_RE.test(ip) || ip.includes(":")) {
    return isPublicIp(ip)
      ? null
      : "Private and local addresses are not allowed";
  }

  // Single-label names are Docker services or LAN hosts (clickhouse, redis, ingest).
  if (
    !host.includes(".") ||
    /\.(localhost|local|internal|lan|home\.arpa)$/.test(host)
  ) {
    return "Use a public hostname";
  }

  return null;
}

/** Dashboard filter keys; each maps to an `analytics.events` column or expression in @beacon/db-clickhouse. */
export const FILTER_KEYS = [
  "path",
  "hostname",
  "title",
  "channel",
  "referrer",
  "referrerUrl",
  "utmSource",
  "utmMedium",
  "utmCampaign",
  "utmTerm",
  "utmContent",
  "browser",
  "browserVersion",
  "os",
  "osVersion",
  "device",
  "screen",
  "country",
  "region",
  "city",
  "language",
  "event",
] as const;

export type FilterKey = (typeof FILTER_KEYS)[number];

/** Custom event properties are filtered as `prop:<name>`. */
export const PROP_FILTER_PREFIX = "prop:";

export type FilterField = FilterKey | `prop:${string}`;

/** `is`/`isNot` match a value exactly; `contains`/`notContains` match a substring, ignoring case. */
export const FILTER_OPERATORS = [
  "is",
  "isNot",
  "contains",
  "notContains",
] as const;

export type FilterOperator = (typeof FILTER_OPERATORS)[number];

/** Matches when any value matches (or, for the negated operators, when none does). */
export interface Filter {
  op: FilterOperator;
  values: string[];
}

export type Filters = Partial<Record<FilterField, Filter>>;

/** The only filters web vitals support: ingest stores no other visit context with them. */
export const VITALS_FILTERS: readonly string[] = [
  "path",
  "browser",
  "device",
  "country",
] satisfies FilterKey[];

export const METRIC_TYPES = [
  "pages",
  "entry",
  "exit",
  "titles",
  "hostnames",
  "channels",
  "referrers",
  "referrerUrls",
  "utmSource",
  "utmMedium",
  "utmCampaign",
  "utmTerm",
  "utmContent",
  "browsers",
  "browserVersions",
  "os",
  "osVersions",
  "devices",
  "screens",
  "countries",
  "regions",
  "cities",
  "languages",
  "events",
  "outbound",
  "downloads",
  "notFound",
  "forms",
] as const;

export type MetricType = (typeof METRIC_TYPES)[number];

/** Breakdowns of revenue. Visit sources come from the visit's first pageview; `pages` is where the event fired. */
export const REVENUE_METRIC_TYPES = [
  "channels",
  "referrers",
  "utmSource",
  "utmMedium",
  "utmCampaign",
  "utmTerm",
  "utmContent",
  "pages",
  "entry",
] as const satisfies MetricType[];

export type RevenueMetricType = (typeof REVENUE_METRIC_TYPES)[number];

/** Analytics tools whose history can be imported. */
export const IMPORT_SOURCES = ["ga4", "plausible", "umami"] as const;

export type ImportSource = (typeof IMPORT_SOURCES)[number];

/** What a website's Google connection is for; each one is its own grant with its own scope. */
export const GOOGLE_SERVICES = ["analytics", "search_console"] as const;

export type GoogleService = (typeof GOOGLE_SERVICES)[number];

/** Where an import reads from. The Umami API key is stored apart, encrypted. */
export const importConfigSchema = z.object({
  /** GA4 property number. */
  propertyId: z.string().regex(/^\d+$/).optional(),
  umamiUrl: z.string().optional(),
  umamiWebsiteId: z.uuid().optional(),
});

export type ImportConfig = z.infer<typeof importConfigSchema>;
