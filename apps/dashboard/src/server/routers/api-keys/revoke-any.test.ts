import { call } from "@orpc/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SafeUser } from "../../auth/session";
import { revokeAny } from "./revoke-any";

const KEY_ID = "4f0c2b9e-8a3d-4c1e-9b7a-2d5e6f708192";
let me: SafeUser;
const findFirst = vi.fn();
const findWebsite = vi.fn();
const where = vi.fn(async () => {});

vi.mock("../../services", () => ({
  getServices: () => ({
    db: {
      query: {
        apiKeys: { findFirst },
        websites: { findFirst: findWebsite },
      },
      delete: () => ({ where }),
    },
  }),
}));
vi.mock("../../auth/session", () => ({
  resolveSession: () => Promise.resolve({ user: me, sessionId: "s1" }),
  toSafeUser: (user: SafeUser) => user,
}));

const as = (role: SafeUser["role"]) => {
  me = { id: "me", email: "me@test.dev", name: "Me", role, totpEnabled: false };
};

const keyOwnedBy = (role: SafeUser["role"]) =>
  findFirst.mockResolvedValueOnce({ id: KEY_ID, user: { role } });
const run = () =>
  call(
    revokeAny,
    { id: KEY_ID },
    {
      context: {
        request: new Request("http://localhost"),
        resHeaders: new Headers(),
      },
    },
  );

describe("revokeAny", () => {
  beforeEach(() => {
    findFirst.mockReset();
    findWebsite.mockReset();
    where.mockClear();
  });

  it("lets an admin revoke another user's key", async () => {
    as("admin");
    keyOwnedBy("viewer");

    await expect(run()).resolves.toEqual({ ok: true });
    expect(where).toHaveBeenCalledOnce();
  });

  it("stops an admin revoking a key for a website they can't access", async () => {
    as("admin");
    findFirst.mockResolvedValueOnce({
      id: KEY_ID,
      websiteId: "site-1",
      user: { role: "viewer" },
    });
    findWebsite.mockResolvedValueOnce({ ownerId: "someone", members: [] });

    await expect(run()).rejects.toThrow(/not found/i);
    expect(where).not.toHaveBeenCalled();
  });

  it("lets an admin revoke a key for a website they own", async () => {
    as("admin");
    findFirst.mockResolvedValueOnce({
      id: KEY_ID,
      websiteId: "site-1",
      user: { role: "viewer" },
    });
    findWebsite.mockResolvedValueOnce({ ownerId: "me", members: [] });

    await expect(run()).resolves.toEqual({ ok: true });
  });

  it("stops an admin revoking a superadmin's key", async () => {
    as("admin");
    keyOwnedBy("superadmin");

    await expect(run()).rejects.toThrow(/superadmin/);
    expect(where).not.toHaveBeenCalled();
  });

  it("lets a superadmin revoke a superadmin's key", async () => {
    as("superadmin");
    keyOwnedBy("superadmin");

    await expect(run()).resolves.toEqual({ ok: true });
  });

  it("forbids viewers", async () => {
    as("viewer");
    keyOwnedBy("viewer");

    await expect(run()).rejects.toThrow(/forbidden/i);
    expect(where).not.toHaveBeenCalled();
  });

  it("404s a missing key", async () => {
    as("superadmin");
    findFirst.mockResolvedValueOnce(undefined);

    await expect(run()).rejects.toThrow(/not found/i);
  });
});
