import { createHash } from "node:crypto";
import type { Db, users } from "@beacon/db-postgres";
import type { Redis } from "ioredis";
import { Secret, TOTP } from "otpauth";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { consumeSecondFactor } from "./second-factor";
import { encryptSecret, hashBackupCode } from "./totp";

const used = new Set<string>();
const redis = {
  set: vi.fn((key: string) => {
    const fresh = !used.has(key);

    used.add(key);

    return Promise.resolve(fresh ? "OK" : null);
  }),
} as unknown as Redis;
const returning = vi.fn();
const db = {
  update: () => ({ set: () => ({ where: () => ({ returning }) }) }),
} as unknown as Db;

const userWith = (fields: Partial<typeof users.$inferSelect>) =>
  ({
    id: "u1",
    totpSecretEncrypted: null,
    backupCodesHash: [],
    ...fields,
  }) as typeof users.$inferSelect;

describe("consumeSecondFactor", () => {
  beforeEach(() => {
    used.clear();
    returning.mockReset();
  });

  it("accepts a TOTP code once", async () => {
    const secret = new Secret({ size: 20 });
    const user = userWith({
      totpSecretEncrypted: encryptSecret(secret.base32),
    });
    const code = new TOTP({ secret }).generate();

    expect(await consumeSecondFactor({ db, redis }, user, code)).toBe(true);
    expect(await consumeSecondFactor({ db, redis }, user, code)).toBe(false);
  });

  it("reads a TOTP code typed with a space as a TOTP code", async () => {
    const secret = new Secret({ size: 20 });
    const user = userWith({
      totpSecretEncrypted: encryptSecret(secret.base32),
    });
    const code = new TOTP({ secret }).generate();

    expect(
      await consumeSecondFactor(
        { db, redis },
        user,
        `${code.slice(0, 3)} ${code.slice(3)}`,
      ),
    ).toBe(true);
  });

  it("consumes current and legacy backup codes only when the row update wins", async () => {
    const legacy = createHash("sha256").update("abcde12345").digest("hex");
    const user = userWith({
      backupCodesHash: [hashBackupCode("1111-2222-3333-4444"), legacy],
    });

    returning.mockResolvedValueOnce([{ id: "u1" }]);
    expect(
      await consumeSecondFactor({ db, redis }, user, "1111 2222 3333 4444"),
    ).toBe(true);

    returning.mockResolvedValueOnce([{ id: "u1" }]);
    expect(await consumeSecondFactor({ db, redis }, user, "ABCDE-12345")).toBe(
      true,
    );

    // A concurrent login already removed it.
    returning.mockResolvedValueOnce([]);
    expect(await consumeSecondFactor({ db, redis }, user, "abcde-12345")).toBe(
      false,
    );

    expect(await consumeSecondFactor({ db, redis }, user, "ffff-ffff")).toBe(
      false,
    );
    expect(returning).toHaveBeenCalledTimes(3);
  });
});
