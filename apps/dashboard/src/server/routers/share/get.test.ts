import { call } from "@orpc/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { SHARE_TOKEN_HEADER } from "@/lib/schemas/sharing";
import { shareAccessToken } from "../../auth/share";
import { get } from "./get";

const website = {
  id: "11111111-1111-4111-8111-111111111111",
  name: "Acme",
  publicShareId: "share-abc",
  publicSharePasswordHash: null as string | null,
  isActive: true,
};

vi.mock("../../services", () => ({
  getServices: () => ({
    db: { query: { websites: { findFirst: () => Promise.resolve(website) } } },
  }),
}));

const run = async (embed: boolean, headers?: Record<string, string>) => {
  const resHeaders = new Headers();
  const result = await call(
    get,
    { shareId: "share-abc", embed },
    {
      context: {
        request: new Request("http://localhost", { headers }),
        resHeaders,
      },
    },
  );

  return { result, cookie: resHeaders.get("set-cookie") };
};

describe("share.get", () => {
  beforeEach(() => {
    website.publicSharePasswordHash = null;
  });

  it("gives an open embed the token and no cookie", async () => {
    const embed = await run(true);

    expect(embed.cookie).toBeNull();
    expect(embed.result).toHaveProperty(
      "token",
      expect.stringMatching(/^\d+\./),
    );

    const page = await run(false);

    expect(page.cookie).toMatch(/SameSite=Lax/i);
    expect(page.result).toMatchObject({ locked: false, token: undefined });
  });

  it("gives a protected embed nothing until it is unlocked", async () => {
    website.publicSharePasswordHash = "hash";

    await expect(run(true)).resolves.toEqual({
      result: { locked: true, name: "Acme" },
      cookie: null,
    });
    await expect(
      run(true, { [SHARE_TOKEN_HEADER]: shareAccessToken(website as never) }),
    ).resolves.toMatchObject({
      result: { locked: false, token: undefined },
      cookie: null,
    });
  });
});
