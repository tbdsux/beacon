import type { users, Db } from "@beacon/db-postgres";
import { sessions } from "@beacon/db-postgres";
import {
  createDatabaseSession,
  parseCookies,
  serializeCookie,
} from "@tbdhdev/auth-session";
import { eq } from "drizzle-orm";
import { env } from "../env";

export const SESSION_COOKIE = "beacon_session";

const TTL_SECONDS = 30 * 24 * 3600;
const TTL_MS = TTL_SECONDS * 1000;
const SEEN_THROTTLE_MS = 5 * 60 * 1000;

// Built on use, so importing this module doesn't read the environment.
const cookieStore = () =>
  createDatabaseSession({
    maxAge: TTL_SECONDS,
    cookieName: SESSION_COOKIE,
    cookie: { secure: env().COOKIE_SECURE },
  });

export type SafeUser = Pick<
  typeof users.$inferSelect,
  "id" | "email" | "name" | "role" | "totpEnabled"
>;

export function toSafeUser(user: typeof users.$inferSelect): SafeUser {
  const { id, email, name, role, totpEnabled } = user;

  return { id, email, name, role, totpEnabled };
}

export function clearSessionCookie(): string {
  return cookieStore().destroy();
}

/** Inserts a session row and returns the `Set-Cookie` value that carries its token. */
export async function createSession(
  db: Pick<Db, "insert">,
  userId: string,
  meta: { ip: string; userAgent: string | null },
): Promise<string> {
  const { session, cookie } = await cookieStore().create(userId, {
    ipAddress: meta.ip,
    userAgent: meta.userAgent?.slice(0, 500),
  });

  await db.insert(sessions).values({
    id: session.id,
    userId,
    tokenHash: session.token,
    expiresAt: session.expiresAt,
    ipAddress: session.ipAddress,
    userAgent: session.userAgent,
  });

  return cookie;
}

/**
 * Resolves the session cookie. Past 50% of its lifetime the session is extended and a
 * refreshed cookie is returned for the caller to set.
 */
export async function resolveSession(db: Db, request: Request) {
  const row = await cookieStore().get(request, (tokenHash) =>
    db.query.sessions.findFirst({
      where: eq(sessions.tokenHash, tokenHash),
      with: { user: true },
    }),
  );

  if (!row) {
    return null;
  }

  const now = Date.now();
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
      // mini-auth has no refresh: send the same token back with a new Max-Age.
      const token = parseCookies(request.headers.get("cookie"))[SESSION_COOKIE];

      setCookie = serializeCookie(SESSION_COOKIE, token!, {
        maxAge: TTL_SECONDS,
        secure: env().COOKIE_SECURE,
      });
    }
  }

  return { sessionId: row.id, user: row.user, setCookie };
}
