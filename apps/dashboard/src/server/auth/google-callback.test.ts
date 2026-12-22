import { decryptSecret, encryptSecret } from "@beacon/shared/server";
import { FAKE_CLIENT, startFakeSources } from "@beacon/shared/testing";
import { call } from "@orpc/server";
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { Route } from "@/routes/api/google/callback";
import { env } from "@/server/env";
import { connect } from "@/server/routers/google/connect";

const websiteId = "11111111-1111-4111-8111-111111111111";
const state = vi.hoisted(() => ({
  session: null as { sessionId: string; user: { id: string } } | null,
  website: undefined as { ownerId: string; members: [] } | undefined,
  redis: new Map<string, string>(),
  saved: [] as {
    websiteId: string;
    service: string;
    refreshTokenEncrypted: string;
  }[],
}));

vi.mock("@/server/auth/session", () => ({
  resolveSession: () => Promise.resolve(state.session),
  toSafeUser: (user: object) => user,
}));
vi.mock("@/server/services", () => ({
  getServices: () => ({
    db: {
      select: () => ({
        from: () =>
          Promise.resolve([
            {
              googleClientId: FAKE_CLIENT.clientId,
              googleClientSecretEncrypted: encryptSecret(
                FAKE_CLIENT.clientSecret,
                env().AUTH_SECRET,
              ),
            },
          ]),
      }),
      insert: () => ({
        values: (row: (typeof state.saved)[number]) => ({
          onConflictDoUpdate: () => {
            state.saved.push(row);

            return Promise.resolve();
          },
        }),
      }),
      query: { websites: { findFirst: () => Promise.resolve(state.website) } },
    },
    redis: {
      set: (key: string, value: string) => {
        state.redis.set(key, value);

        return Promise.resolve("OK");
      },
      getdel: (key: string) => {
        const value = state.redis.get(key) ?? null;

        state.redis.delete(key);

        return Promise.resolve(value);
      },
    },
  }),
}));

let fake: Awaited<ReturnType<typeof startFakeSources>>;

beforeAll(async () => {
  fake = await startFakeSources();
  vi.stubEnv("IMPORT_TEST_SERVER", fake.url);
});
afterAll(async () => {
  vi.unstubAllEnvs();
  await fake.close();
});
beforeEach(() => {
  state.session = { sessionId: "s1", user: { id: "u1" } };
  state.website = { ownerId: "u1", members: [] };
  state.redis.clear();
  state.saved = [];
});

/** Starts connecting and returns the address Google would send the browser to. */
async function consent(answer: "allow" | "deny" = "allow") {
  const { url } = await call(
    connect,
    { websiteId, service: "analytics" },
    {
      context: {
        request: new Request("http://localhost"),
        resHeaders: new Headers(),
      },
    },
  );
  const page = await (await fetch(url)).text();

  return new RegExp(`id="${answer}" href="([^"]+)"`)
    .exec(page)![1]!
    .replaceAll("&amp;", "&");
}

const visit = (url: string) => {
  const { GET } = Route.options.server!.handlers as unknown as {
    GET: (args: { request: Request }) => Promise<Response>;
  };

  return GET({ request: new Request(url) });
};

describe("Google callback", () => {
  it("stores the refresh token encrypted and goes back to the website", async () => {
    const response = await visit(await consent());

    expect(response.status).toBe(302);
    expect(response.headers.get("location")).toBe(
      `/websites/${websiteId}?tab=settings&google=connected`,
    );
    expect(state.saved).toHaveLength(1);
    expect(state.saved[0]).toMatchObject({ websiteId, service: "analytics" });

    const { refreshTokenEncrypted } = state.saved[0]!;

    expect(refreshTokenEncrypted).not.toContain("fake-refresh");
    expect(
      fake.state.refreshTokens.has(
        decryptSecret(refreshTokenEncrypted, env().AUTH_SECRET),
      ),
    ).toBe(true);
  });

  it("accepts a state only once", async () => {
    const url = await consent();

    await visit(url);

    expect((await visit(url)).status).toBe(400);
    expect(state.saved).toHaveLength(1);
  });

  it("refuses another session's state and leaves it usable", async () => {
    const url = await consent();

    state.session = { sessionId: "s2", user: { id: "u1" } };
    expect((await visit(url)).status).toBe(400);
    state.session = null;
    expect((await visit(url)).status).toBe(400);
    expect(state.saved).toHaveLength(0);

    state.session = { sessionId: "s1", user: { id: "u1" } };
    expect((await visit(url)).status).toBe(302);
  });

  it("refuses a state that was changed or is missing", async () => {
    const url = new URL(await consent());
    const [nonce, mac] = url.searchParams.get("state")!.split(".");

    for (const forged of [`${nonce}x.${mac}`, `${nonce}.`, nonce!, ""]) {
      url.searchParams.set("state", forged);
      expect((await visit(url.toString())).status).toBe(400);
    }

    expect(state.saved).toHaveLength(0);
  });

  it("checks access again when the browser comes back", async () => {
    const url = await consent();

    state.website = { ownerId: "someone-else", members: [] };

    expect((await visit(url)).status).toBe(404);
    expect(state.saved).toHaveLength(0);
  });

  it("says so when the person refused", async () => {
    const response = await visit(await consent("deny"));

    expect(response.headers.get("location")).toContain("google=denied");
    expect(state.saved).toHaveLength(0);
  });
});
