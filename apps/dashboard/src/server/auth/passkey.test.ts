import type { Redis } from "ioredis";
import { describe, expect, it } from "vitest";
import { saveChallenge, takeChallenge } from "./passkey";

const store = new Map<string, string>();
const redis = {
  set: (key: string, value: string) => {
    store.set(key, value);

    return Promise.resolve("OK");
  },
  getdel: (key: string) => {
    const value = store.get(key) ?? null;

    store.delete(key);

    return Promise.resolve(value);
  },
} as unknown as Redis;

describe("passkey challenges", () => {
  it("are single use and bound to what they were issued for", async () => {
    await saveChallenge(redis, "c1", "register:u1");
    await expect(takeChallenge(redis, "c1", "register:u2")).rejects.toThrow(
      /expired/,
    );
    // The failed try burned it.
    await expect(takeChallenge(redis, "c1", "register:u1")).rejects.toThrow(
      /expired/,
    );

    await saveChallenge(redis, "c2", "login");
    await expect(takeChallenge(redis, "c2", "login")).resolves.toEqual({
      challenge: "c2",
      rpId: "localhost",
      origin: "http://localhost:3000",
    });
    await expect(takeChallenge(redis, "c2", "login")).rejects.toThrow(
      /expired/,
    );
  });
});
