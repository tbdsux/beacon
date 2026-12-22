import { websites } from "@beacon/db-postgres";
import { encryptSecret } from "@beacon/shared/server";
import { startFakeSources } from "@beacon/shared/testing";
import { call } from "@orpc/server";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { env } from "../../env";
import { remove } from "./delete";

const websiteId = "11111111-1111-4111-8111-111111111111";
const deleted = vi.fn(() => Promise.resolve());

vi.mock("../../auth/website-access", () => ({
  requireWebsite: () => Promise.resolve({}),
}));
vi.mock("../../auth/session", () => ({
  resolveSession: () => Promise.resolve({ sessionId: "s1", user: {} }),
  toSafeUser: (user: object) => user,
}));
vi.mock("../../services", () => ({
  getServices: () => ({
    db: {
      select: () => ({
        from: () => ({
          where: () =>
            Promise.resolve([
              {
                refreshTokenEncrypted: encryptSecret(
                  "refresh",
                  env().AUTH_SECRET,
                ),
              },
            ]),
        }),
      }),
      delete: (table: unknown) => {
        expect(table).toBe(websites);

        return { where: deleted };
      },
    },
    queues: { maintenance: { add: () => Promise.resolve() } },
  }),
}));

let fake: Awaited<ReturnType<typeof startFakeSources>>;

beforeAll(async () => {
  fake = await startFakeSources();
});
afterAll(async () => {
  vi.unstubAllEnvs();
  await fake.close();
});

const run = () =>
  call(
    remove,
    { websiteId },
    {
      context: {
        request: new Request("http://localhost"),
        resHeaders: new Headers(),
      },
    },
  );

it("gives up Beacon's access at Google with the website", async () => {
  vi.stubEnv("IMPORT_TEST_SERVER", fake.url);
  fake.state.refreshTokens.set("refresh", "scope");

  await run();

  expect(deleted).toHaveBeenCalledTimes(1);
  expect(fake.state.refreshTokens.size).toBe(0);
});

it("deletes the website even when Google does not answer", async () => {
  vi.stubEnv("IMPORT_TEST_SERVER", "http://127.0.0.1:1");

  await expect(run()).resolves.toEqual({ ok: true });
  expect(deleted).toHaveBeenCalledTimes(1);
});
