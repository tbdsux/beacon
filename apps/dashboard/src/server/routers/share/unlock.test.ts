import { call } from "@orpc/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { hashPassword } from "../../auth/password";
import { unlock } from "./unlock";

const findFirst = vi.fn();
const hit = vi.fn(() => Promise.resolve(1));
const get = vi.fn(() => Promise.resolve<string | null>(null));

vi.mock("../../services", () => ({
  getServices: () => ({
    db: { query: { websites: { findFirst } } },
    redis: { eval: hit, get },
  }),
}));

const run = (
  password: string,
  embed = false,
  resHeaders: Headers = new Headers(),
) =>
  call(
    unlock,
    { shareId: "share-abc", password, embed },
    { context: { request: new Request("http://localhost"), resHeaders } },
  );

/** Keys `isRateLimited` incremented. */
const counted = () => hit.mock.calls.map((args: unknown[]) => args[2]);

describe("share.unlock", () => {
  beforeEach(async () => {
    hit.mockClear();
    findFirst.mockClear();
    get.mockResolvedValue(null);
    findFirst.mockResolvedValue({
      id: "11111111-1111-4111-8111-111111111111",
      publicShareId: "share-abc",
      publicSharePasswordHash: await hashPassword("correct-horse"),
      isActive: true,
    });
  });

  it("counts a wrong guess against the link", async () => {
    await expect(run("guess")).rejects.toThrow(/incorrect/i);
    expect(counted()).toContain("ratelimit:share:id:share-abc");
  });

  it("does not count a successful unlock against the link", async () => {
    await expect(run("correct-horse")).resolves.toEqual({ token: undefined });
    expect(counted()).not.toContain("ratelimit:share:id:share-abc");
  });

  it("hands the token to an embed only, next to its cookie", async () => {
    const resHeaders = new Headers();
    const { token } = await run("correct-horse", true, resHeaders);

    expect(token).toMatch(/^\d+\./);
    expect(resHeaders.get("set-cookie")).toContain(
      `beacon_share_embed_11111111-1111-4111-8111-111111111111=${token}`,
    );
  });

  it("refuses once the link has 100 failed guesses", async () => {
    get.mockResolvedValue("100");

    await expect(run("correct-horse")).rejects.toThrow(/too many/i);
    expect(findFirst).not.toHaveBeenCalled();
  });
});
