import type { ApiKeyScope } from "@beacon/shared";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { authenticateApiKey } from "./api-key";

const SITE = "4f0c2b9e-8a3d-4c1e-9b7a-2d5e6f708192";
const findKey = vi.fn();
const findWebsite = vi.fn();
const updateKey = vi.fn(async () => {});
const hit = vi.fn();

vi.mock("../services", () => ({
  getServices: () => ({
    db: {
      query: {
        apiKeys: { findFirst: findKey },
        websites: { findFirst: findWebsite },
      },
      update: () => ({ set: () => ({ where: updateKey }) }),
    },
    redis: { eval: hit },
  }),
}));

const key = {
  id: "key-1",
  scopes: ["read:stats", "write:annotations"],
  websiteId: null as string | null,
  expiresAt: null as Date | null,
  lastUsedAt: null as Date | null,
  user: { id: "me", role: "viewer" },
};
const run = (
  scope: ApiKeyScope = "read:stats",
  authorization = "Bearer bcn_secret",
) =>
  authenticateApiKey(
    new Request("http://localhost", {
      headers: { Authorization: authorization },
    }),
    scope,
    SITE,
  );

describe("authenticateApiKey", () => {
  beforeEach(() => {
    findKey.mockReset().mockResolvedValue(key);
    findWebsite.mockReset().mockResolvedValue({ ownerId: "me", members: [] });
    hit.mockReset().mockResolvedValue(1);
    updateKey.mockClear();
  });

  it("accepts a key whose owner can access the website", async () => {
    await expect(run()).resolves.toMatchObject({ id: "key-1" });
    await expect(run("write:annotations")).resolves.toBeDefined();
    expect(updateKey).toHaveBeenCalledTimes(2);
  });

  it("answers 401 to a missing, unknown or expired key", async () => {
    await expect(run("read:stats", "Basic abc")).rejects.toMatchObject({
      status: 401,
    });

    findKey.mockResolvedValueOnce(undefined);
    await expect(run()).rejects.toMatchObject({ status: 401 });

    findKey.mockResolvedValueOnce({ ...key, expiresAt: new Date(0) });
    await expect(run()).rejects.toMatchObject({ status: 401 });
  });

  it("answers 403 to a wrong scope, another website or lost access", async () => {
    await expect(run("write:events")).rejects.toMatchObject({ status: 403 });

    findKey.mockResolvedValueOnce({ ...key, websiteId: "another-site" });
    await expect(run()).rejects.toMatchObject({ status: 403 });

    findWebsite.mockResolvedValueOnce({ ownerId: "someone", members: [] });
    await expect(run()).rejects.toMatchObject({ status: 403 });
  });

  it("lets a website's viewers read it but not write to it", async () => {
    findWebsite.mockResolvedValue({
      ownerId: "someone",
      members: [{ role: "viewer" }],
    });

    await expect(run()).resolves.toBeDefined();
    await expect(run("write:annotations")).rejects.toMatchObject({
      status: 403,
    });
  });

  it("answers 429 over the limit and does not record the use", async () => {
    hit.mockResolvedValue(121);

    await expect(run()).rejects.toMatchObject({ status: 429 });
    expect(updateKey).not.toHaveBeenCalled();
  });

  it("records the use at most once a minute", async () => {
    findKey.mockResolvedValue({ ...key, lastUsedAt: new Date() });
    await run();

    expect(updateKey).not.toHaveBeenCalled();
  });
});
