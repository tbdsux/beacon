// Server-only helpers (node:crypto, SMTP) shared by the dashboard and worker.
// Browser code imports "@beacon/shared" only; oxlint blocks this entry point there.
import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes,
} from "node:crypto";
import { lookup } from "node:dns/promises";
import { BlockList, isIP } from "node:net";
import nodemailer from "nodemailer";
import { importTestServer, type GoogleApp } from "./google";
import type { SmtpSecurity } from "./index";

// The "totp:" label predates SMTP secrets; changing it would make stored secrets unreadable.
const key = (authSecret: string) =>
  createHash("sha256").update(`totp:${authSecret}`).digest();

const IV_BYTES = 12;
const TAG_BYTES = 16;

/** AES-256-GCM, stored as base64(iv | tag | ciphertext). */
export function encryptSecret(plain: string, authSecret: string): string {
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv("aes-256-gcm", key(authSecret), iv, {
    authTagLength: TAG_BYTES,
  });
  const data = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);

  return Buffer.concat([iv, cipher.getAuthTag(), data]).toString("base64");
}

export function decryptSecret(stored: string, authSecret: string): string {
  const raw = Buffer.from(stored, "base64");

  // A short input would otherwise yield a truncated (forgeable) GCM tag.
  if (raw.length < IV_BYTES + TAG_BYTES) {
    throw new Error("Invalid ciphertext");
  }

  const decipher = createDecipheriv(
    "aes-256-gcm",
    key(authSecret),
    raw.subarray(0, IV_BYTES),
    { authTagLength: TAG_BYTES },
  );

  decipher.setAuthTag(raw.subarray(IV_BYTES, IV_BYTES + TAG_BYTES));

  return Buffer.concat([
    decipher.update(raw.subarray(IV_BYTES + TAG_BYTES)),
    decipher.final(),
  ]).toString("utf8");
}

/** The SMTP columns of `app.system_settings`. */
export interface SmtpSettings {
  smtpHost: string | null;
  smtpPort: number;
  smtpSecurity: SmtpSecurity;
  smtpUser: string | null;
  smtpPasswordEncrypted: string | null;
  mailFrom: string | null;
}

/** Email features stay off until a superadmin saves an SMTP host and sender. */
export const isEmailConfigured = (s: SmtpSettings): boolean =>
  Boolean(s.smtpHost && s.mailFrom);

export interface Mail {
  to: string;
  subject: string;
  text: string;
}

// Loopback and LAN relays are a deliberate superadmin choice; link-local (cloud metadata) and
// unspecified addresses never host SMTP. IPv4-mapped IPv6 matches the IPv4 rules.
const blockedSmtpAddresses = new BlockList();

blockedSmtpAddresses.addSubnet("0.0.0.0", 8, "ipv4");
blockedSmtpAddresses.addSubnet("169.254.0.0", 16, "ipv4");
blockedSmtpAddresses.addAddress("::", "ipv6");
blockedSmtpAddresses.addSubnet("fe80::", 10, "ipv6");
blockedSmtpAddresses.addAddress("fd00:ec2::254", "ipv6");

/** Throws when the SMTP host is, or resolves to, a link-local / metadata / unspecified address. */
async function assertSmtpHostAllowed(host: string): Promise<void> {
  // shortcut: checks the addresses at send time, nodemailer resolves again (DNS rebinding); fine for a superadmin-only setting.
  const addresses = isIP(host)
    ? [{ address: host, family: isIP(host) }]
    : await lookup(host, { all: true });

  for (const { address, family } of addresses) {
    if (blockedSmtpAddresses.check(address, family === 6 ? "ipv6" : "ipv4")) {
      throw new Error(`SMTP host ${host} resolves to a blocked address`);
    }
  }
}

export async function sendMail(
  s: SmtpSettings,
  authSecret: string,
  mail: Mail,
): Promise<void> {
  if (!s.smtpHost || !s.mailFrom) {
    throw new Error("Email is not configured");
  }

  await assertSmtpHostAllowed(s.smtpHost);

  const transport = nodemailer.createTransport({
    host: s.smtpHost,
    port: s.smtpPort,
    secure: s.smtpSecurity === "tls",
    requireTLS: s.smtpSecurity === "starttls",
    ignoreTLS: s.smtpSecurity === "none",
    auth: s.smtpUser
      ? {
          user: s.smtpUser,
          pass: s.smtpPasswordEncrypted
            ? decryptSecret(s.smtpPasswordEncrypted, authSecret)
            : "",
        }
      : undefined,
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 20_000,
  });

  try {
    await transport.sendMail({ from: s.mailFrom, ...mail });
  } finally {
    transport.close();
  }
}

export * from "./google";

/** The Google columns of `app.system_settings` as an OAuth client, or null while it is not set up. */
export function googleApp(
  s:
    | {
        googleClientId: string | null;
        googleClientSecretEncrypted: string | null;
      }
    | undefined,
  authSecret: string,
): GoogleApp | null {
  return s?.googleClientId && s.googleClientSecretEncrypted
    ? {
        clientId: s.googleClientId,
        clientSecret: decryptSecret(s.googleClientSecretEncrypted, authSecret),
        testServer: importTestServer(),
      }
    : null;
}
