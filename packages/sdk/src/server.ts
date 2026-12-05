// Server-side events for any runtime with `fetch`: Node, Bun, Deno, edge functions, CI.
// Authenticated with an API key, so never import this into browser code.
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
