import { users, type Db } from "@beacon/db-postgres";
import { hash, verify } from "@node-rs/argon2";
import { ORPCError } from "@orpc/server";
import { eq } from "drizzle-orm";
import type { Redis } from "ioredis";
import { isRateLimited } from "./rate-limit";

// @node-rs/argon2 defaults to Argon2id.
export function hashPassword(password: string): Promise<string> {
  return hash(password);
}

let dummyHash: Promise<string> | undefined;

/** Unknown accounts are checked against a real dummy hash so timing does not reveal which emails exist. */
export async function verifyPassword(
  passwordHash: string | undefined,
  password: string,
): Promise<boolean> {
  const target =
    passwordHash ?? (await (dummyHash ??= hash("beacon-timing-dummy")));

  try {
    return (await verify(target, password)) && passwordHash !== undefined;
  } catch {
    return false;
  }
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
