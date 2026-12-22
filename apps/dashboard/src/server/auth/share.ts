import { createHmac, timingSafeEqual } from "node:crypto";
import type { websites } from "@beacon/db-postgres";
import { parseCookie, stringifySetCookie } from "cookie";
import { SHARE_TOKEN_HEADER } from "@/lib/schemas/sharing";
import { env } from "../env";

type Website = typeof websites.$inferSelect;

const TTL_SECONDS = 7 * 24 * 3600;

const cookieName = (websiteId: string, embed: boolean) =>
  `beacon_share_${embed ? "embed_" : ""}${websiteId}`;

// Bound to the share id and password hash, so rotating either invalidates old cookies.
function sign(website: Website, exp: string): string {
  return createHmac("sha256", env().AUTH_SECRET)
    .update(
      `share:${website.id}:${website.publicShareId}:${website.publicSharePasswordHash ?? ""}:${exp}`,
    )
    .digest("base64url");
}

/**
 * Proof that the visitor opened the share link (and entered its password, if any). Set by
 * `share.get` for open links and by `share.unlock` for protected ones; the websiteId alone is
 * public (it is in every tracking snippet), so analytics never trust it by itself.
 */
export function shareAccessToken(website: Website): string {
  const exp = String(Math.floor(Date.now() / 1000) + TTL_SECONDS);

  return `${exp}.${sign(website, exp)}`;
}

/**
 * Remembers the access. Browsers drop Lax cookies in an iframe on another site, so a protected embed
 * gets its own SameSite=None one, Partitioned so that it is only sent under the site framing it. Both
 * need Secure: over plain HTTP the embed's cookie stays Lax and works on the same site only.
 */
export function shareAccessCookie(website: Website, embed = false): string {
  const secure = env().COOKIE_SECURE;
  const crossSite = embed && secure;

  return stringifySetCookie({
    name: cookieName(website.id, embed),
    value: shareAccessToken(website),
    httpOnly: true,
    sameSite: crossSite ? "none" : "lax",
    partitioned: crossSite,
    secure,
    path: "/",
    maxAge: TTL_SECONDS,
  });
}

/** Accepts either cookie, or the token header an embed sends. */
export function hasShareAccess(request: Request, website: Website): boolean {
  if (!website.publicShareId || !website.isActive) {
    return false;
  }

  const cookies = parseCookie(request.headers.get("cookie") ?? "");

  return [
    cookies[cookieName(website.id, false)],
    cookies[cookieName(website.id, true)],
    request.headers.get(SHARE_TOKEN_HEADER),
  ].some((token) => isValidToken(website, token));
}

function isValidToken(
  website: Website,
  token: string | null | undefined,
): boolean {
  const [exp = "", mac = ""] = token?.split(".") ?? [];

  if (!(Number(exp) * 1000 > Date.now())) {
    return false;
  }

  const given = Buffer.from(mac);
  const expected = Buffer.from(sign(website, exp));

  return given.length === expected.length && timingSafeEqual(given, expected);
}
