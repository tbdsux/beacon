// Other tools name browsers, systems and channels their own way. These map to the names Beacon's
// ingest service and channel rules use, so imported rows join Beacon's; unknown names stay as they are.

const BROWSERS: Record<string, string> = {
  "microsoft edge": "Edge",
  "edge-chromium": "Edge",
  "edge-ios": "Edge",
  crios: "Chrome",
  "chromium-webview": "Chrome",
  fxios: "Firefox",
  "mobile safari": "Safari",
  "safari (in-app)": "Safari",
  ios: "Safari",
  "ios-webview": "Safari",
  samsung: "Samsung Browser",
  "samsung internet": "Samsung Browser",
  "opera-mini": "Opera Mini",
  ie: "Internet Explorer",
  android: "Android browser",
  "android webview": "Android browser",
  "android browser": "Android browser",
  facebook: "Facebook App",
  instagram: "Instagram App",
  miui: "Miui Browser",
  yandexbrowser: "Yandex Browser",
};

const SYSTEMS: Record<string, string> = {
  mac: "macOS",
  macos: "macOS",
  macintosh: "macOS",
  "mac os": "macOS",
  "mac os x": "macOS",
  ipados: "iOS",
  "android os": "Android",
  "chrome os": "ChromeOS",
  cros: "ChromeOS",
  "gnu/linux": "Linux",
};

const DEVICES: Record<string, string> = {
  desktop: "desktop",
  laptop: "desktop",
  "ultra-wide": "desktop",
  mobile: "mobile",
  tablet: "tablet",
};

const CHANNELS: Record<string, string> = {
  direct: "Direct",
  referral: "Referral",
  llm: "Referral",
  "organic shopping": "Referral",
  email: "Email",
  display: "Display",
  affiliate: "Affiliates",
  affiliates: "Affiliates",
  "organic search": "Organic search",
  "organic social": "Organic social",
  "organic video": "Organic video",
  "paid search": "Paid search",
  "paid social": "Paid social",
  "paid video": "Paid video",
  "paid shopping": "Paid other",
  "paid other": "Paid other",
  "paid ads": "Paid other",
  "cross-network": "Paid other",
};

const lookup = (names: Record<string, string>, key: string) =>
  Object.hasOwn(names, key) ? names[key] : undefined;

const capitalized = (name: string) =>
  name === name.toLowerCase()
    ? name.charAt(0).toUpperCase() + name.slice(1)
    : name;

export const browserName = (name: string) =>
  lookup(BROWSERS, name.toLowerCase()) ?? capitalized(name);

/** Umami keeps the Windows version in the name ("Windows 10"). */
export const systemName = (name: string) =>
  lookup(SYSTEMS, name.toLowerCase()) ??
  (/^windows (?!phone)/i.test(name) ? "Windows" : name);

export const deviceName = (name: string) =>
  lookup(DEVICES, name.toLowerCase()) ?? "other";

/** Accepts "Organic Search" (GA4) and "organicSearch" (Umami). */
export const channelName = (name: string) =>
  lookup(CHANNELS, name.replaceAll(/([a-z])([A-Z])/g, "$1 $2").toLowerCase()) ??
  "Other";

/** `en-us` as browsers report it: `en-US`. */
export function languageTag(code: string): string {
  try {
    return Intl.getCanonicalLocales(code)[0] ?? code;
  } catch {
    return code;
  }
}

/** ISO 3166-1 alpha-2, or null for anything else. */
export const countryCode = (code: string) =>
  /^[a-z]{2}$/i.test(code) ? code.toUpperCase() : null;

/** Host and path of a referrer, with or without a scheme, as ingest stores them. */
export function referrerParts(
  referrer: string,
): { host: string; url: string } | null {
  const url = URL.parse(
    /^[a-z][a-z0-9+.-]*:\/\//i.test(referrer)
      ? referrer
      : `https://${referrer}`,
  );
  const host = url?.hostname.replace(/^www\./, "");

  return url && host?.includes(".")
    ? { host, url: `${host}${url.pathname}` }
    : null;
}
