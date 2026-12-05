import { Secret, TOTP } from "otpauth";
import { describe, expect, it } from "vitest";
import { isSameOrigin } from "../request";
import {
  decryptSecret,
  encryptSecret,
  generateBackupCodes,
  hashBackupCode,
  verifyTotp,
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

  it("verifies current codes only", () => {
    const secret = new Secret({ size: 20 });
    const code = new TOTP({ secret }).generate();

    expect(verifyTotp(secret.base32, code)).toEqual(expect.any(Number));
    expect(
      verifyTotp(secret.base32, code === "000000" ? "111111" : "000000"),
    ).toBeNull();
  });

  it("normalizes backup codes before hashing", () => {
    const [code = ""] = generateBackupCodes(1);

    expect(code).toMatch(/^[0-9a-f]{4}(-[0-9a-f]{4}){3}$/);
    expect(hashBackupCode(code.toUpperCase().replace("-", " "))).toBe(
      hashBackupCode(code),
    );
  });
});

describe("isSameOrigin", () => {
  const req = (headers: Record<string, string>) =>
    new Request("http://localhost/api/rpc/x", { method: "POST", headers });

  it("allows same-origin and origin-less requests, blocks cross-site", () => {
    expect(
      isSameOrigin(req({ host: "a.test", origin: "https://a.test" })),
    ).toBe(true);
    expect(isSameOrigin(req({ host: "a.test" }))).toBe(true);
    expect(
      isSameOrigin(req({ host: "a.test", origin: "https://evil.test" })),
    ).toBe(false);
    expect(
      isSameOrigin(req({ host: "a.test", "sec-fetch-site": "cross-site" })),
    ).toBe(false);
    expect(
      isSameOrigin(
        req({
          host: "a.test",
          "x-forwarded-host": "evil.test",
          origin: "https://evil.test",
        }),
      ),
    ).toBe(false);
  });
});
