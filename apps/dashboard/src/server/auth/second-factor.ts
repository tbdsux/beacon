import { users, type Db } from "@beacon/db-postgres";
import { verifyTotp } from "@tbdhdev/auth-otp";
import { and, eq, sql } from "drizzle-orm";
import type { Redis } from "ioredis";
import { backupCodeHashes, decryptSecret } from "./totp";

/** Accepts an unused TOTP code or consumes a one-time backup code. */
export async function consumeSecondFactor(
  { db, redis }: { db: Db; redis: Redis },
  user: typeof users.$inferSelect,
  code: string,
): Promise<boolean> {
  if (user.totpSecretEncrypted && /^\d{6}$/.test(code.replace(/\s/g, ""))) {
    // The matched 30s time step, ±1 step of drift.
    const step = await verifyTotp(
      code.replace(/\s/g, ""),
      decryptSecret(user.totpSecretEncrypted),
    );

    // A code stays valid for up to 90s; remembering its step for 120s stops replays.
    return (
      step !== null &&
      (await redis.set(
        `totp:used:${user.id}:${step}`,
        "1",
        "EX",
        120,
        "NX",
      )) === "OK"
    );
  }

  const hashed = backupCodeHashes(code).find((h) =>
    user.backupCodesHash.includes(h),
  );

  if (!hashed) {
    return false;
  }

  // Remove-if-present in one statement, so two logins racing on one code can't both win.
  const consumed = await db
    .update(users)
    .set({
      backupCodesHash: sql`array_remove(${users.backupCodesHash}, ${hashed})`,
    })
    .where(
      and(
        eq(users.id, user.id),
        sql`${hashed} = ANY(${users.backupCodesHash})`,
      ),
    )
    .returning({ id: users.id });

  return consumed.length > 0;
}
