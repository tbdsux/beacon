import { isIP } from "node:net";
import { env } from "./env";

/**
 * The visitor's address for rate limits and session metadata. With TRUST_PROXY the reverse
 * proxy's X-Real-IP (or the hop it appended last to X-Forwarded-For) wins; earlier XFF entries
 * are client-controlled. Otherwise it is the socket peer, which srvx exposes as `request.ip`.
 */
export function clientIp(request: Request): string {
  if (env().TRUST_PROXY) {
    const forwarded =
      request.headers.get("x-real-ip")?.trim() ||
      request.headers.get("x-forwarded-for")?.split(",").at(-1)?.trim();

    if (forwarded && isIP(forwarded)) {
      return forwarded;
    }
  }

  // Only a non-Node runtime (or a hand-built Request in tests) lacks a peer address.
  return (request as Request & { ip?: string }).ip ?? "unknown";
}

/** CSRF guard for state-changing requests: the Origin must match the served host. */
export function isSameOrigin(request: Request): boolean {
  if (request.headers.get("sec-fetch-site") === "cross-site") {
    return false;
  }

  const origin = request.headers.get("origin");

  if (!origin) {
    return true;
  }

  // Nginx forwards the public Host header unchanged, so X-Forwarded-Host (client-settable) is ignored.
  try {
    return new URL(origin).host === request.headers.get("host");
  } catch {
    return false;
  }
}
