import { hash as hashArgon2 } from "@node-rs/argon2";
import { describe, expect, it } from "vitest";
import { hashPassword, passwordNeedsRehash, verifyPassword } from "./password";
import {
  decryptSecret,
  encryptSecret,
  generateBackupCodes,
  hashBackupCode,
} from "./totp";

describe("totp helpers", () => {
  it("round-trips encrypted secrets and rejects tampering", () => {
    const stored = encryptSecret("JBSWY3DPEHPK3PXP");

    expect(decryptSecret(stored)).toBe("JBSWY3DPEHPK3PXP");

    const tampered = Buffer.from(stored, "base64");

    tampered.writeUInt8(
      tampered.readUInt8(tampered.length - 1) ^ 1,
      tampered.length - 1,
    );
    expect(() => decryptSecret(tampered.toString("base64"))).toThrow();
  });

  it("normalizes backup codes before hashing", () => {
    const [code = ""] = generateBackupCodes(1);

    expect(code).toMatch(/^[0-9a-f]{4}(-[0-9a-f]{4}){3}$/);
    expect(hashBackupCode(code.toUpperCase().replace("-", " "))).toBe(
      hashBackupCode(code),
    );
  });
});

describe("passwords", () => {
  it("verifies mini-auth and pre-migration argon2 hashes, flagging argon2 for rehash", async () => {
    const legacy = await hashArgon2("correct-horse");
    const current = await hashPassword("correct-horse");

    expect(await verifyPassword(legacy, "correct-horse")).toBe(true);
    expect(await verifyPassword(legacy, "wrong-horse")).toBe(false);
    expect(await verifyPassword(current, "correct-horse")).toBe(true);
    expect(await verifyPassword(current, "wrong-horse")).toBe(false);
    expect(await verifyPassword(undefined, "correct-horse")).toBe(false);
    expect(passwordNeedsRehash(legacy)).toBe(true);
    expect(passwordNeedsRehash(current)).toBe(false);
  });

  it("takes as long for pre-migration hashes as for unknown accounts", async () => {
    const legacy = await hashArgon2("correct-horse");
    // Fastest of three runs, so a GC pause can't skew one side.
    const ms = async (stored?: string) => {
      const runs = [];

      for (let i = 0; i < 3; i++) {
        const start = performance.now();

        await verifyPassword(stored, "wrong-horse");
        runs.push(performance.now() - start);
      }

      return Math.min(...runs);
    };

    // Unfixed, argon2 alone is ~5x faster than the PBKDF2 dummy.
    expect((await ms(legacy)) / (await ms(undefined))).toBeGreaterThan(0.6);
  });
});
