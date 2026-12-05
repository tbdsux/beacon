import { createHash, createHmac, randomBytes } from "node:crypto";
import {
  decryptSecret as decrypt,
  encryptSecret as encrypt,
} from "@beacon/shared/server";
import { Secret, TOTP } from "otpauth";
import { env } from "../env";

export const encryptSecret = (plain: string) =>
  encrypt(plain, env().AUTH_SECRET);

export const decryptSecret = (stored: string) =>
  decrypt(stored, env().AUTH_SECRET);

export function newTotp(label: string, issuer: string) {
  return new TOTP({ issuer, label, secret: new Secret({ size: 20 }) });
}

/** The 30s time step the code belongs to (±1 step of drift), or null when it does not match. */
export function verifyTotp(secretBase32: string, code: string): number | null {
  const totp = new TOTP({ secret: Secret.fromBase32(secretBase32) });
  const timestamp = Date.now();
  const delta = totp.validate({
    token: code.replace(/\s/g, ""),
    window: 1,
    timestamp,
  });

  return delta === null ? null : totp.counter({ timestamp }) + delta;
}

/**
 * Stored-hash candidates for a typed backup code: keyed HMAC for current codes, then bare
 * SHA-256 for codes issued before it, which keep working until 2FA is set up again.
 */
export function backupCodeHashes(code: string): [string, string] {
  const normalized = code.replace(/[\s-]/g, "").toLowerCase();

  return [
    createHmac("sha256", env().AUTH_SECRET)
      .update(`backup:${normalized}`)
      .digest("hex"),
    createHash("sha256").update(normalized).digest("hex"),
  ];
}

export const hashBackupCode = (code: string) => backupCodeHashes(code)[0];

/** 64-bit codes shown as xxxx-xxxx-xxxx-xxxx. */
export function generateBackupCodes(count = 10): string[] {
  return Array.from({ length: count }, () =>
    randomBytes(8)
      .toString("hex")
      .replace(/(.{4})(?!$)/g, "$1-"),
  );
}
