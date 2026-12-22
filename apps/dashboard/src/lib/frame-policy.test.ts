import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { startInstance } from "@/start";
import { framePolicyFor } from "./frame-policy";

const at = (path: string) => framePolicyFor(`https://beacon.test${path}`);

describe("framePolicyFor", () => {
  it("lets other sites frame an embedded share page", () => {
    for (const path of [
      "/share/abc?embed=true",
      "/share/abc/?embed=true",
      "/share/abc?embed=true&theme=dark&range=7d&filters=%7B%7D",
    ]) {
      expect(at(path), path).toBe("frame-ancestors *");
    }
  });

  it("refuses every other page", () => {
    for (const path of [
      "/",
      "/login?embed=true",
      "/settings/users?embed=true",
      "/invite?embed=true",
      "/share/abc",
      "/share/abc?embed=false",
      "/share/abc?embed=1",
      "/share/abc/more?embed=true",
      "/share/../login?embed=true",
      "/share/%2e%2e/settings/users?embed=true",
      "/login?next=/share/abc?embed=true",
      "/api/rpc/share/get?embed=true",
    ]) {
      expect(at(path), path).toBe("frame-ancestors 'none'");
    }
  });

  it("is what the bundled Nginx looks for to drop X-Frame-Options", () => {
    const template = readFileSync(
      resolve(
        import.meta.dirname,
        "../../../../infra/nginx/templates/beacon-frame-options.conf.template",
      ),
      "utf8",
    );
    const map = /map \$upstream_http_content_security_policy [^}]+}/.exec(
      template,
    )?.[0];

    expect(map).toContain("default DENY;");
    expect(map).toContain(`"${at("/share/abc?embed=true")}" "";`);
  });
});

describe("start.ts", () => {
  const respond = async (path: string, headers?: Record<string, string>) => {
    const { requestMiddleware } = await startInstance.getOptions();
    const response = new Response(null, { headers });

    await requestMiddleware![0].options.server!({
      request: new Request(`https://beacon.test${path}`),
      next: vi.fn(() => Promise.resolve({ response })),
    } as never);

    return response.headers.get("content-security-policy");
  };

  it("sends the policy with every response, and keeps a stricter one", async () => {
    await expect(respond("/login")).resolves.toBe("frame-ancestors 'none'");
    await expect(respond("/share/abc?embed=true")).resolves.toBe(
      "frame-ancestors *",
    );
    await expect(
      respond("/share/abc?embed=true", {
        "content-security-policy": "default-src 'none'",
      }),
    ).resolves.toBe("default-src 'none'");
  });
});
