import type { Db, websites } from "@beacon/db-postgres";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { SafeUser } from "./session";
import { hasShareAccess, shareAccessCookie } from "./share";
import { requireAnalyticsAccess } from "./website-access";

type Website = typeof websites.$inferSelect;

const site = (fields: Partial<Website> = {}) =>
  ({
    id: "11111111-1111-4111-8111-111111111111",
    ownerId: "owner",
    publicShareId: "share-abc",
    publicSharePasswordHash: null,
    isActive: true,
    ...fields,
  }) as Website;

/** A request carrying the cookie a Set-Cookie header would have stored. */
const withCookie = (setCookie?: string) =>
  new Request("http://localhost/", {
    headers: setCookie ? { cookie: setCookie.split(";")[0]! } : {},
  });

describe("hasShareAccess", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("needs the cookie from opening the link, not just the public websiteId", () => {
    expect(hasShareAccess(withCookie(), site())).toBe(false);
    expect(hasShareAccess(withCookie(shareAccessCookie(site())), site())).toBe(
      true,
    );
  });

  it("drops access when the link is rotated, the password changes, or the site is paused", () => {
    const req = withCookie(shareAccessCookie(site()));

    expect(hasShareAccess(req, site({ publicShareId: "share-new" }))).toBe(
      false,
    );
    expect(hasShareAccess(req, site({ publicSharePasswordHash: "h" }))).toBe(
      false,
    );
    expect(hasShareAccess(req, site({ isActive: false }))).toBe(false);
    expect(hasShareAccess(req, site({ publicShareId: null }))).toBe(false);
  });

  it("expires server-side and survives garbage cookies", () => {
    const req = withCookie(shareAccessCookie(site()));

    vi.useFakeTimers({ now: Date.now() + 8 * 86_400_000 });
    expect(hasShareAccess(req, site())).toBe(false);
    vi.useRealTimers();

    const cookie = `beacon_share_${site().id}`;

    for (const value of ["", "x", "9999999999.é", "NaN.abc"]) {
      expect(
        hasShareAccess(
          withCookie(`${cookie}=${encodeURIComponent(value)}`),
          site(),
        ),
      ).toBe(false);
    }
  });
});

describe("requireAnalyticsAccess", () => {
  const viewer: SafeUser = {
    id: "u1",
    email: "u@test.dev",
    name: "U",
    role: "viewer",
    totpEnabled: false,
  };
  const dbFor = (website: Website) =>
    ({
      query: {
        websites: {
          findFirst: () => Promise.resolve({ ...website, members: [] }),
        },
      },
    }) as unknown as Db;

  it("lets a signed-in non-member use a share link", async () => {
    const website = site();
    const ctx = {
      db: dbFor(website),
      user: viewer,
      request: withCookie(shareAccessCookie(website)),
    };

    await expect(
      requireAnalyticsAccess(ctx, website.id),
    ).resolves.toMatchObject({ shared: true });
    await expect(
      requireAnalyticsAccess({ ...ctx, request: withCookie() }, website.id),
    ).rejects.toThrow(/not found/i);
  });
});
