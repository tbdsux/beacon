import { createCipheriv, createHash, randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  decryptSecret,
  encryptSecret,
  isEmailConfigured,
  sendMail,
} from "./server";

describe("secret box", () => {
  it("round-trips and rejects a different key", () => {
    const stored = encryptSecret("smtp-password", "a".repeat(32));

    expect(decryptSecret(stored, "a".repeat(32))).toBe("smtp-password");
    expect(() => decryptSecret(stored, "b".repeat(32))).toThrow();
  });

  it("still reads secrets stored before the explicit tag length", () => {
    const iv = randomBytes(12);
    const cipher = createCipheriv(
      "aes-256-gcm",
      createHash("sha256")
        .update(`totp:${"a".repeat(32)}`)
        .digest(),
      iv,
    );
    const data = Buffer.concat([
      cipher.update("legacy", "utf8"),
      cipher.final(),
    ]);
    const stored = Buffer.concat([iv, cipher.getAuthTag(), data]);

    expect(decryptSecret(stored.toString("base64"), "a".repeat(32))).toBe(
      "legacy",
    );
  });

  it("rejects input too short to hold a full tag", () => {
    const stored = Buffer.from(encryptSecret("", "a".repeat(32)), "base64");

    expect(() =>
      decryptSecret(stored.subarray(0, 16).toString("base64"), "a".repeat(32)),
    ).toThrow(/Invalid ciphertext/);
  });
});

describe("sendMail", () => {
  const settings = {
    smtpHost: "169.254.169.254",
    smtpPort: 25,
    smtpSecurity: "none" as const,
    smtpUser: null,
    smtpPasswordEncrypted: null,
    mailFrom: "beacon@example.com",
  };
  const mail = { to: "a@example.com", subject: "s", text: "t" };

  it("refuses metadata and unspecified addresses before connecting", async () => {
    await expect(sendMail(settings, "x", mail)).rejects.toThrow(/blocked/);
    await expect(
      sendMail({ ...settings, smtpHost: "0.0.0.0" }, "x", mail),
    ).rejects.toThrow(/blocked/);
    await expect(
      sendMail({ ...settings, smtpHost: "::ffff:169.254.169.254" }, "x", mail),
    ).rejects.toThrow(/blocked/);
  });
});

describe("isEmailConfigured", () => {
  const base = {
    smtpHost: "smtp.example.com",
    smtpPort: 587,
    smtpSecurity: "starttls" as const,
    smtpUser: null,
    smtpPasswordEncrypted: null,
    mailFrom: "Beacon <beacon@example.com>",
  };

  it("needs both a host and a sender", () => {
    expect(isEmailConfigured(base)).toBe(true);
    expect(isEmailConfigured({ ...base, smtpHost: null })).toBe(false);
    expect(isEmailConfigured({ ...base, mailFrom: null })).toBe(false);
  });
});
