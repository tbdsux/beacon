import { createHash } from "node:crypto";
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import {
  createGoogleApi,
  exchangeGoogleCode,
  googleAuthUrl,
  importTestServer,
  revokeGoogleToken,
} from "./google";
import { FAKE_CLIENT, FAKE_SITES, startFakeSources } from "./testing";

let fake: Awaited<ReturnType<typeof startFakeSources>>;

const redirectUri = "https://beacon.test/api/google/callback";
const codeVerifier = "verifier";
const app = () => ({ ...FAKE_CLIENT, testServer: fake.url });

/** Clicks "Allow" on the consent page and returns the code. */
async function consent(service: "analytics" | "search_console") {
  const page = await fetch(
    googleAuthUrl(app(), {
      service,
      redirectUri,
      state: "s",
      codeChallenge: createHash("sha256")
        .update(codeVerifier)
        .digest("base64url"),
    }),
  );
  const link = /id="allow" href="([^"]+)"/.exec(await page.text())![1]!;

  return new URL(link.replaceAll("&amp;", "&")).searchParams.get("code")!;
}

async function connect(service: "analytics" | "search_console") {
  return exchangeGoogleCode(app(), {
    service,
    code: await consent(service),
    codeVerifier,
    redirectUri,
  });
}

const tokenRequests = () =>
  fake.state.requests.filter((r) => r === "POST /google/token").length;

beforeAll(async () => {
  fake = await startFakeSources();
});
afterAll(() => fake.close());
beforeEach(() => {
  Object.assign(fake.state, {
    quotaErrors: 0,
    accessTokenSeconds: 3600,
    requests: [],
  });
});

describe("sign-in", () => {
  it("needs the PKCE verifier and accepts a code once", async () => {
    const input = {
      service: "analytics" as const,
      code: await consent("analytics"),
      redirectUri,
    };

    await expect(
      exchangeGoogleCode(app(), {
        ...input,
        code: await consent("analytics"),
        codeVerifier: "stolen",
      }),
    ).rejects.toMatchObject({ kind: "reconnect" });

    await expect(
      exchangeGoogleCode(app(), { ...input, codeVerifier }),
    ).resolves.toMatch(/^fake-refresh-/);
    await expect(
      exchangeGoogleCode(app(), { ...input, codeVerifier }),
    ).rejects.toMatchObject({ kind: "reconnect" });
  });

  it("refuses a sign-in that did not grant the scope", async () => {
    await expect(
      exchangeGoogleCode(app(), {
        service: "search_console",
        code: await consent("analytics"),
        codeVerifier,
        redirectUri,
      }),
    ).rejects.toMatchObject({
      kind: "rejected",
      message: "Access was not granted",
    });
  });

  it("names a wrong client secret without repeating it", async () => {
    await expect(
      createGoogleApi(
        { ...app(), clientSecret: "wrong-secret" },
        "token",
      ).listSearchConsoleSites(),
    ).rejects.toMatchObject({
      kind: "rejected",
      message: expect.not.stringContaining("wrong-secret") as string,
    });
  });
});

describe("calls", () => {
  it("reuses an access token and renews it when it has expired", async () => {
    const refreshToken = await connect("search_console");
    const api = createGoogleApi(app(), refreshToken);

    await api.listSearchConsoleSites();
    expect(await api.listSearchConsoleSites()).toEqual(FAKE_SITES);
    // One for the sign-in, one for the first call.
    expect(tokenRequests()).toBe(2);

    vi.useFakeTimers({ now: Date.now() + 3600_000, toFake: ["Date"] });
    await expect(api.listSearchConsoleSites()).resolves.toEqual(FAKE_SITES);
    vi.useRealTimers();
    expect(tokenRequests()).toBe(3);
  });

  it("gives up when Google refuses a fresh access token too", async () => {
    const api = createGoogleApi(app(), await connect("search_console"));

    fake.state.accessTokenSeconds = -1;

    await expect(api.listSearchConsoleSites()).rejects.toMatchObject({
      kind: "reconnect",
    });
    // The sign-in, the first try and one more.
    expect(tokenRequests()).toBe(3);
  });

  it("asks to reconnect after the grant was revoked", async () => {
    const refreshToken = await connect("analytics");
    const api = createGoogleApi(app(), refreshToken);

    await api.listGa4Properties();
    vi.stubEnv("IMPORT_TEST_SERVER", fake.url);
    await revokeGoogleToken(refreshToken);
    vi.unstubAllEnvs();

    await expect(api.listGa4Properties()).rejects.toMatchObject({
      kind: "reconnect",
    });
  });

  it("reports how long to wait when the quota is used up", async () => {
    const api = createGoogleApi(app(), await connect("search_console"));
    const query = () =>
      api.querySearchAnalytics(FAKE_SITES[0]!, {
        startDate: "2026-01-01",
        endDate: "2026-01-01",
        dimensions: ["query"],
        type: "web",
        rowLimit: 10,
        startRow: 0,
      });

    Object.assign(fake.state, { quotaErrors: 1, retryAfter: 90 });

    await expect(query()).rejects.toMatchObject({
      kind: "quota",
      retryAfterMs: 90_000,
    });
    await expect(query()).resolves.toBeDefined();
  });

  it("leaves out properties the account has not verified", async () => {
    const api = createGoogleApi(app(), await connect("search_console"));

    expect(await api.listSearchConsoleSites()).not.toContain(
      "https://unverified.example/",
    );
  });
});

it("never talks to a test server in production", () => {
  vi.stubEnv("IMPORT_TEST_SERVER", "http://127.0.0.1:1");
  expect(importTestServer()).toBe("http://127.0.0.1:1");
  vi.stubEnv("NODE_ENV", "production");
  expect(importTestServer()).toBeUndefined();
  vi.unstubAllEnvs();
});
