import type { Db, websites } from "@beacon/db-postgres";
import type { Redis } from "ioredis";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SHARE_TOKEN_HEADER } from "@/lib/schemas/sharing";
import type * as Env from "../env";
import type { SafeUser } from "./session";
import { hasShareAccess, shareAccessCookie, shareAccessToken } from "./share";
import { requireAnalyticsAccess } from "./website-access";

let secure = true;

vi.mock("../env", async (original) => {
  const actual = await original<typeof Env>();

  return { env: () => ({ ...actual.env(), COOKIE_SECURE: secure }) };
});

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

describe("shareAccessCookie", () => {
  afterEach(() => {
    secure = true;
  });

  /** The attributes only, lower-cased. */
  const attributes = (cookie: string) =>
    cookie
      .toLowerCase()
      .split("; ")
      .slice(1)
      .filter((a) => !a.startsWith("max-age"))
      .sort();

  it("is sent to other sites for an embed only, and per framing site", () => {
    expect(attributes(shareAccessCookie(site()))).toEqual([
      "httponly",
      "path=/",
      "samesite=lax",
      "secure",
    ]);
    expect(attributes(shareAccessCookie(site(), true))).toEqual([
      "httponly",
      "partitioned",
      "path=/",
      "samesite=none",
      "secure",
    ]);
  });

  it("stays Lax over plain HTTP, where browsers refuse SameSite=None", () => {
    secure = false;

    expect(attributes(shareAccessCookie(site(), true))).toEqual([
      "httponly",
      "path=/",
      "samesite=lax",
    ]);
  });

  it("opens the dashboard as the embed's cookie or, without cookies, as a header", () => {
    const withToken = (token: string) =>
      new Request("http://localhost/", {
        headers: { [SHARE_TOKEN_HEADER]: token },
      });
    const token = shareAccessToken(site());

    expect(
      hasShareAccess(withCookie(shareAccessCookie(site(), true)), site()),
    ).toBe(true);
    expect(hasShareAccess(withToken(token), site())).toBe(true);
    expect(hasShareAccess(withToken(`${token}x`), site())).toBe(false);
    expect(
      hasShareAccess(withToken(token), site({ publicSharePasswordHash: "h" })),
    ).toBe(false);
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

  /** Counts hits like the rate limiter's script. */
  const fakeRedis = () => {
    let hits = 0;

    return { eval: () => Promise.resolve(++hits) } as unknown as Redis;
  };

  const sharedCtx = (website: Website) => ({
    db: dbFor(website),
    redis: fakeRedis(),
    user: null,
    request: withCookie(shareAccessCookie(website)),
    ip: "203.0.113.7",
  });

  it("lets a signed-in non-member use a share link", async () => {
    const website = site();
    const ctx = { ...sharedCtx(website), user: viewer };

    await expect(
      requireAnalyticsAccess(ctx, website.id),
    ).resolves.toMatchObject({ shared: true });
    await expect(
      requireAnalyticsAccess({ ...ctx, request: withCookie() }, website.id),
    ).rejects.toThrow(/not found/i);
  });

  it("refuses event property filters on a share link", async () => {
    const website = site();

    await expect(
      requireAnalyticsAccess(sharedCtx(website), website.id, {
        "prop:email": { op: "contains", values: ["@"] },
      }),
    ).rejects.toThrow(/event properties/);
    await expect(
      requireAnalyticsAccess(sharedCtx(website), website.id, {
        country: { op: "is", values: ["US"] },
      }),
    ).resolves.toMatchObject({ shared: true });
  });

  it("limits how fast one address can query a share link", async () => {
    const website = site();
    const ctx = sharedCtx(website);

    for (let i = 0; i < 240; i++) {
      await requireAnalyticsAccess(ctx, website.id);
    }

    await expect(requireAnalyticsAccess(ctx, website.id)).rejects.toThrow(
      /too many requests/i,
    );
  });
});
