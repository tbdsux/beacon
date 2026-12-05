import { createHash, randomBytes, randomUUID } from "node:crypto";
import type { users, Db } from "@beacon/db-postgres";
import { sessions } from "@beacon/db-postgres";
import { parseCookie, stringifySetCookie } from "cookie";
import { eq } from "drizzle-orm";
import { env } from "../env";

export const SESSION_COOKIE = "beacon_session";

const TTL_MS = 30 * 24 * 3600 * 1000;
const SEEN_THROTTLE_MS = 5 * 60 * 1000;

export type SafeUser = Pick<
  typeof users.$inferSelect,
  "id" | "email" | "name" | "role" | "totpEnabled"
>;

export function toSafeUser(user: typeof users.$inferSelect): SafeUser {
  const { id, email, name, role, totpEnabled } = user;

  return { id, email, name, role, totpEnabled };
}

export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export function sessionCookie(token: string, expiresAt: Date): string {
  return stringifySetCookie({
    name: SESSION_COOKIE,
    value: token,
    httpOnly: true,
    sameSite: "lax",
    secure: env().COOKIE_SECURE,
    path: "/",
    expires: expiresAt,
  });
}

export function clearSessionCookie(): string {
  return stringifySetCookie({
    name: SESSION_COOKIE,
    value: "",
    httpOnly: true,
    sameSite: "lax",
    secure: env().COOKIE_SECURE,
    path: "/",
    maxAge: 0,
  });
}

export async function createSession(
  db: Pick<Db, "insert">,
  userId: string,
  meta: { ip: string; userAgent: string | null },
) {
  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + TTL_MS);

  await db.insert(sessions).values({
    id: randomUUID(),
    userId,
    tokenHash: hashToken(token),
    expiresAt,
    ipAddress: meta.ip,
    userAgent: meta.userAgent?.slice(0, 500),
  });

  return { token, expiresAt };
}

export function readSessionToken(request: Request): string | undefined {
  return parseCookie(request.headers.get("cookie") ?? "")[SESSION_COOKIE];
}

/**
 * Resolves the session cookie. Past 50% of its lifetime the session is extended and a
 * refreshed cookie is returned for the caller to set.
 */
export async function resolveSession(db: Db, request: Request) {
  const token = readSessionToken(request);

  if (!token) {
    return null;
  }

  const row = await db.query.sessions.findFirst({
    where: eq(sessions.tokenHash, hashToken(token)),
    with: { user: true },
  });
  const now = Date.now();

  if (!row || row.expiresAt.getTime() <= now) {
    return null;
  }

  const refresh = row.expiresAt.getTime() - now < TTL_MS / 2;
  const stale = now - row.lastSeenAt.getTime() > SEEN_THROTTLE_MS;
  let setCookie: string | undefined;

  if (refresh || stale) {
    const expiresAt = refresh ? new Date(now + TTL_MS) : row.expiresAt;

    await db
      .update(sessions)
      .set({ expiresAt, lastSeenAt: new Date(now) })
      .where(eq(sessions.id, row.id));

    if (refresh) {
      setCookie = sessionCookie(token, expiresAt);
    }
  }

  return { sessionId: row.id, user: row.user, setCookie };
}
