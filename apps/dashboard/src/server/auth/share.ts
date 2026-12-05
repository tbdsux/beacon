import { createHmac, timingSafeEqual } from "node:crypto";
import type { websites } from "@beacon/db-postgres";
import { parseCookie, stringifySetCookie } from "cookie";
import { env } from "../env";

type Website = typeof websites.$inferSelect;

const TTL_SECONDS = 7 * 24 * 3600;

const cookieName = (websiteId: string) => `beacon_share_${websiteId}`;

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
export function shareAccessCookie(website: Website): string {
  const exp = String(Math.floor(Date.now() / 1000) + TTL_SECONDS);

  return stringifySetCookie({
    name: cookieName(website.id),
    value: `${exp}.${sign(website, exp)}`,
    httpOnly: true,
    sameSite: "lax",
    secure: env().COOKIE_SECURE,
    path: "/",
    maxAge: TTL_SECONDS,
  });
}

export function hasShareAccess(request: Request, website: Website): boolean {
  if (!website.publicShareId || !website.isActive) {
    return false;
  }

  const token = parseCookie(request.headers.get("cookie") ?? "")[
    cookieName(website.id)
  ];
  const [exp = "", mac = ""] = token?.split(".") ?? [];

  if (!(Number(exp) * 1000 > Date.now())) {
    return false;
  }

  const given = Buffer.from(mac);
  const expected = Buffer.from(sign(website, exp));

  return given.length === expected.length && timingSafeEqual(given, expected);
}
