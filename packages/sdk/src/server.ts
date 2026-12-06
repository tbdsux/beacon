// Server-side events, and a first-party proxy for browser events, for any runtime with `fetch`:
// Node, Bun, Deno, edge functions, CI. Authenticated with an API key, so never import this into
// browser code.
// Same shape as the browser entry's BeaconProps. Defined here so the server entry never pulls in
// the DOM-based core, even for type checking.
export type BeaconProps = Record<string, string | number | boolean>;

export interface BeaconServerConfig {
  /** Website id from the Beacon dashboard. */
  websiteId: string;
  /** Full event URL: your Beacon origin + ingest prefix + event path, e.g. `https://beacon.example.com/x/e`. */
  endpoint: string;
  /** API key with the `write:events` scope. Keep it in a server-only env var. */
  apiKey: string;
  /** Give up on a request (and reject) after this many milliseconds. Default `5000`. */
  timeoutMs?: number;
}

/** Optional request details. Forward `ip` and `userAgent` to count the event toward the end user's visit. */
export interface BeaconEventContext {
  /** Page the event belongs to (absolute URL). */
  url?: string;
  title?: string;
  referrer?: string;
  /** The end user's IP, e.g. from `x-forwarded-for`. Used for the visitor hash and country, never stored. */
  ip?: string;
  /** The end user's `user-agent` header. */
  userAgent?: string;
  /** Your own user id, like `identify()` in the browser. */
  distinctId?: string;
  language?: string;
}

export interface BeaconServer {
  /** Send a custom event. Rejects if Beacon refuses it (bad key, unknown website, invalid payload). */
  track(
    name: string,
    props?: BeaconProps,
    context?: BeaconEventContext,
  ): Promise<void>;
  /** Send an identify event for `distinctId`, with optional traits. */
  identify(
    distinctId: string,
    traits?: BeaconProps,
    context?: BeaconEventContext,
  ): Promise<void>;
}

export function createBeaconServer(config: BeaconServerConfig): BeaconServer {
  const send = async (
    type: string,
    name: string,
    props: BeaconProps | undefined,
    {
      url,
      title,
      referrer,
      ip,
      userAgent,
      distinctId,
      language,
    }: BeaconEventContext = {},
  ) => {
    // Without a key, ingest would treat this as a browser event and answer an unhelpful 403.
    // Trimmed: a key read from a secrets file often ends in a newline, which no header may hold.
    const apiKey = config.apiKey?.trim();
    const websiteId = config.websiteId?.trim();

    for (const [field, value] of Object.entries({ apiKey, websiteId })) {
      if (!value) {
        throw new Error(`Beacon did not send "${name}": ${field} is missing`);
      }
    }

    const response = await fetch(config.endpoint, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      // Fields picked one by one: extra keys on a context object can't replace the event's own.
      body: JSON.stringify({
        website: websiteId,
        type,
        name,
        props,
        url,
        title,
        referrer,
        ip,
        language,
        user_agent: userAgent,
        id: distinctId,
      }),
      signal: AbortSignal.timeout(config.timeoutMs ?? 5000),
    });

    // The status is the whole answer: free the connection instead of leaving the body unread.
    await response.body?.cancel().catch(() => undefined);

    if (!response.ok) {
      throw new Error(`Beacon rejected "${name}": HTTP ${response.status}`);
    }
  };

  return {
    track: (name, props, context) => send("event", name, props, context),
    identify: (distinctId, traits, context) =>
      send("identify", "identify", traits, { ...context, distinctId }),
  };
}

export interface BeaconProxyConfig {
  /** Full event URL: your Beacon origin + ingest prefix + event path, e.g. `https://beacon.example.com/x/e`. */
  endpoint: string;
  /** API key with the `write:events` scope. It vouches for the visitor IP the proxy forwards. */
  apiKey: string;
  /**
   * The visitor's IP, from a source your host guarantees: `forwardedFor(request)` behind a proxy that
   * sets `x-forwarded-for` (Vercel, Caddy), Cloudflare's `cf-connecting-ip`, ... Without one, Beacon
   * tells visitors apart only by user agent, with no country, and they share one rate limit.
   */
  // `| undefined`: lookups like `forwardedFor()` return it, which exactOptionalPropertyTypes refuses.
  clientIp?: string | null | undefined;
  /** Give up on Beacon after this many milliseconds and answer 502. Default `5000`. */
  timeoutMs?: number;
}

// The browser headers ingest reads. Cookies and everything else stay on your server.
const PROXIED_HEADERS = [
  "content-type",
  "user-agent",
  "accept-language",
  "origin",
  "dnt",
  "sec-gpc",
];

/**
 * The last `x-forwarded-for` entry: the visitor's IP behind a proxy that sets or appends to the header
 * (Vercel, Caddy, Nginx with `$proxy_add_x_forwarded_for`). With nothing in front, visitors write
 * their own, so don't use it there.
 */
export function forwardedFor(request: Request): string | undefined {
  return (
    request.headers.get("x-forwarded-for")?.split(",").at(-1)?.trim() ||
    undefined
  );
}

let warnedNoIp = false;

/**
 * Forwards a browser event, posted by `@tbdhdev/beacon-sdk` to a route on your own site, to Beacon. Ad
 * blockers that refuse requests to analytics hosts let a same-site request through. Answers with
 * Beacon's status and no body. Point the browser SDK's `endpoint` at the route, e.g. `/api/e`.
 */
export async function proxyBeacon(
  request: Request,
  config: BeaconProxyConfig,
): Promise<Response> {
  const apiKey = config.apiKey?.trim();

  for (const [field, value] of Object.entries({
    endpoint: config.endpoint,
    apiKey,
  })) {
    if (!value) {
      return new Response(`Beacon proxy: ${field} is missing`, { status: 500 });
    }
  }

  const ip = config.clientIp?.trim();

  if (!ip && !warnedNoIp) {
    warnedNoIp = true;
    console.warn(
      "Beacon proxy: no visitor IP, so visitors are told apart only by user agent and share one rate limit. Pass clientIp.",
    );
  }

  const headers = new Headers({
    Authorization: `Bearer ${apiKey}`,
    // Ingest's ProxyHeader. "unknown" still marks the request as proxied, so browser rules apply.
    "Beacon-Forwarded-For": ip || "unknown",
    // Left out, the runtime sends its own ("node", "*"), which Beacon would take for the visitor's.
    "User-Agent": "",
    "Accept-Language": "",
  });

  for (const name of PROXIED_HEADERS) {
    const value = request.headers.get(name);

    if (value !== null) {
      headers.set(name, value);
    }
  }

  // Streamed, not buffered: Beacon stops reading past its 16 KiB cap, so a huge upload never sits in
  // your server's memory. `duplex` is required for a stream body but missing from the DOM types.
  const init: RequestInit & { duplex: "half" } = {
    method: "POST",
    headers,
    body: request.body,
    duplex: "half",
    signal: AbortSignal.timeout(config.timeoutMs ?? 5000),
  };

  try {
    const response = await fetch(config.endpoint, init);

    await response.body?.cancel().catch(() => undefined);

    return new Response(null, { status: response.status });
  } catch {
    // Unreachable, timed out, or a malformed endpoint: the visitor's page must not care.
    return new Response(null, { status: 502 });
  }
}
