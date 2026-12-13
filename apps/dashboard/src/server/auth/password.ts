import { users, type Db } from "@beacon/db-postgres";
import { verify as verifyArgon2 } from "@node-rs/argon2";
import { ORPCError } from "@orpc/server";
import { hash, needsRehash, verify } from "@tbdhdev/auth-password";
import { eq } from "drizzle-orm";
import type { Redis } from "ioredis";
import { isRateLimited } from "./rate-limit";

// PBKDF2 runs in Web Crypto off the main thread; mini-auth's scrypt would block it ~0.4s per check.
// OWASP's iteration count for PBKDF2-HMAC-SHA512.
const OPTIONS = { iterations: 210_000 };

export function hashPassword(password: string): Promise<string> {
  return hash(password, OPTIONS);
}

/** True for argon2 hashes from before mini-auth and for hashes with older settings. */
export function passwordNeedsRehash(stored: string): boolean {
  return needsRehash(stored, OPTIONS);
}

let dummyHash: Promise<string> | undefined;

const dummy = () => (dummyHash ??= hashPassword("beacon-timing-dummy"));

/** Unknown accounts are checked against a real dummy hash so timing does not reveal which emails exist. */
export async function verifyPassword(
  passwordHash: string | undefined,
  password: string,
): Promise<boolean> {
  // shortcut: argon2 hashes from before mini-auth; drop @node-rs/argon2 once no user or share link has one.
  if (passwordHash?.startsWith("$argon2")) {
    // argon2 takes ~6ms, PBKDF2 ~33ms: a parallel dummy check keeps these accounts as slow as unknown ones.
    const [ok] = await Promise.all([
      verifyArgon2(passwordHash, password).catch(() => false),
      verify(password, await dummy()),
    ]);

    return ok;
  }

  const target = passwordHash ?? (await dummy());

  return (await verify(password, target)) && passwordHash !== undefined;
}

/**
 * Re-authenticates the signed-in user: their row when `password` is right, else null.
 * Throttled per account so a stolen session can't brute-force the password.
 */
export async function checkCurrentPassword(
  ctx: { db: Db; redis: Redis; user: { id: string } },
  password: string,
) {
  if (await isRateLimited(ctx.redis, `password:${ctx.user.id}`, 10, 900)) {
    throw new ORPCError("TOO_MANY_REQUESTS", {
      message: "Too many attempts. Try again later.",
    });
  }

  const user = await ctx.db.query.users.findFirst({
    where: eq(users.id, ctx.user.id),
  });

  return (await verifyPassword(user?.passwordHash, password)) ? user! : null;
}
