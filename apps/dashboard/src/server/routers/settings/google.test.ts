import { decryptSecret } from "@beacon/shared/server";
import { call } from "@orpc/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { env } from "../../env";
import { get } from "./get";
import { updateGoogle } from "./update-google";

const CLIENT = "1-a.apps.googleusercontent.com";
const state = vi.hoisted(() => ({
  role: "superadmin",
  row: {} as Record<string, string | null>,
  reconnect: 0,
}));

vi.mock("../../auth/session", () => ({
  resolveSession: () =>
    Promise.resolve({ sessionId: "s1", user: { id: "u1", role: state.role } }),
  toSafeUser: (user: object) => user,
}));
vi.mock("../../services", () => {
  const update = () => ({
    set: (values: Record<string, string | null | boolean>) => {
      if ("needsReconnect" in values) {
        state.reconnect++;
      } else {
        Object.assign(state.row, values);
      }
    },
  });

  return {
    getServices: () => ({
      db: {
        select: () => ({ from: () => Promise.resolve([state.row]) }),
        transaction: (run: (tx: object) => Promise<void>) => run({ update }),
      },
    }),
  };
});

const context = {
  context: {
    request: new Request("http://localhost"),
    resHeaders: new Headers(),
  },
};
const save = (googleClientId: string, googleClientSecret: string) =>
  call(updateGoogle, { googleClientId, googleClientSecret }, context);

describe("Google settings", () => {
  beforeEach(() => {
    state.role = "superadmin";
    state.row = {
      googleClientId: null,
      googleClientSecretEncrypted: null,
      smtpPasswordEncrypted: null,
    };
    state.reconnect = 0;
  });

  it("encrypts the secret and only says that there is one", async () => {
    await save(CLIENT, "very-secret");

    const settings = await call(get, undefined, context);

    expect(
      decryptSecret(state.row.googleClientSecretEncrypted!, env().AUTH_SECRET),
    ).toBe("very-secret");
    expect(settings).toMatchObject({
      googleClientId: CLIENT,
      googleClientSecretSet: true,
      googleRedirectUri: "http://localhost:3000/api/google/callback",
    });
    expect(
      Object.keys(settings).filter((k) => k.endsWith("Encrypted")),
    ).toEqual([]);
  });

  it("keeps the secret when it is left empty, but not for another client", async () => {
    await save(CLIENT, "very-secret");

    const saved = state.row.googleClientSecretEncrypted;

    await save(CLIENT, "");
    expect(state.row.googleClientSecretEncrypted).toBe(saved);
    // Only the first save changed the client.
    expect(state.reconnect).toBe(1);

    await expect(save("2-b.apps.googleusercontent.com", "")).rejects.toThrow(
      /client secret that belongs/,
    );
  });

  it("forgets the secret when Google is turned off", async () => {
    await save(CLIENT, "very-secret");
    await save("", "");

    expect(state.row).toMatchObject({
      googleClientId: null,
      googleClientSecretEncrypted: null,
    });
    expect(state.reconnect).toBe(2);
  });

  it("is for superadmins only", async () => {
    state.role = "admin";

    await expect(save(CLIENT, "very-secret")).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
  });
});
