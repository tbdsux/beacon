import { beforeEach, describe, expect, it, vi } from "vitest";
import { clientIp } from "./request";

const env = vi.hoisted(() => ({ TRUST_PROXY: false }));

vi.mock("./env", () => ({ env: () => env }));

const req = (headers: Record<string, string>, ip?: string) =>
  Object.assign(new Request("http://localhost/", { headers }), { ip });

describe("clientIp", () => {
  beforeEach(() => {
    env.TRUST_PROXY = false;
  });

  it("uses the socket peer and ignores headers without TRUST_PROXY", () => {
    expect(clientIp(req({ "x-forwarded-for": "1.1.1.1" }, "203.0.113.9"))).toBe(
      "203.0.113.9",
    );
    expect(clientIp(req({ "x-real-ip": "1.1.1.1" }, "::1"))).toBe("::1");
  });

  it("trusts X-Real-IP, then the rightmost X-Forwarded-For hop", () => {
    env.TRUST_PROXY = true;

    expect(
      clientIp(
        req(
          { "x-real-ip": "198.51.100.7", "x-forwarded-for": "6.6.6.6" },
          "10.0.0.2",
        ),
      ),
    ).toBe("198.51.100.7");
    expect(
      clientIp(req({ "x-forwarded-for": "6.6.6.6, 198.51.100.7" }, "10.0.0.2")),
    ).toBe("198.51.100.7");
  });

  it("falls back to the peer when proxy headers are missing or not an IP", () => {
    env.TRUST_PROXY = true;

    expect(clientIp(req({}, "10.0.0.2"))).toBe("10.0.0.2");
    expect(clientIp(req({ "x-real-ip": "evil" }, "10.0.0.2"))).toBe("10.0.0.2");
  });
});
