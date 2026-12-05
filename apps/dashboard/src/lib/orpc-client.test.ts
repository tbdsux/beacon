import { beforeEach, describe, expect, it, vi } from "vitest";
import { client, onSessionExpired } from "./orpc-client";

const expired = vi.fn();

// The link takes `fetch` when the module loads, so stub it before the import above runs.
vi.hoisted(() => {
  vi.stubGlobal("fetch", () =>
    Promise.resolve(
      Response.json(
        {
          json: {
            defined: false,
            code: "UNAUTHORIZED",
            message: "Unauthorized",
          },
        },
        { status: 401 },
      ),
    ),
  );
});
onSessionExpired(expired);

describe("onSessionExpired", () => {
  beforeEach(() => expired.mockClear());

  it("runs when a call finds the session gone", async () => {
    await expect(client.websites.list()).rejects.toThrow();
    expect(expired).toHaveBeenCalledOnce();
  });

  it("skips wrong passwords, which answer UNAUTHORIZED too", async () => {
    await expect(
      client.auth.login({ email: "a@b.co", password: "x", totpCode: "" }),
    ).rejects.toThrow();
    await expect(
      client.share.unlock({ shareId: "s", password: "x" }),
    ).rejects.toThrow();
    expect(expired).not.toHaveBeenCalled();
  });
});
