import { afterEach, describe, expect, it, vi } from "vitest";
import { type BeaconEventContext, createBeaconServer } from "./server.js";

const fetchMock = vi.fn((_url: string, _init: RequestInit): Promise<Response> =>
  Promise.resolve(new Response(null, { status: 202 })),
);

vi.stubGlobal("fetch", fetchMock);
afterEach(() => fetchMock.mockClear());

const beacon = createBeaconServer({
  websiteId: "site-1",
  endpoint: "https://analytics.test/x/e",
  apiKey: "bk_secret",
});

const lastRequest = () => {
  const [url, init] = fetchMock.mock.calls.at(-1)!;

  return {
    url,
    headers: init.headers as Record<string, string>,
    body: JSON.parse(init.body as string) as Record<string, unknown>,
  };
};

describe("server", () => {
  it("posts a custom event with the API key and forwarded request details", async () => {
    await beacon.track(
      "purchase",
      { amount: 49 },
      { ip: "203.0.113.7", userAgent: "Mozilla/5.0", distinctId: "user_1" },
    );

    const { url, headers, body } = lastRequest();

    expect(url).toBe("https://analytics.test/x/e");
    expect(headers.Authorization).toBe("Bearer bk_secret");
    expect(body).toEqual({
      website: "site-1",
      type: "event",
      name: "purchase",
      props: { amount: 49 },
      ip: "203.0.113.7",
      user_agent: "Mozilla/5.0",
      id: "user_1",
    });
  });

  it("sends identify with the distinct id and traits", async () => {
    await beacon.identify("user_1", { plan: "pro" });

    expect(lastRequest().body).toMatchObject({
      type: "identify",
      name: "identify",
      id: "user_1",
      props: { plan: "pro" },
    });
  });

  it("keeps the event's own fields when the context carries extra keys", async () => {
    await beacon.track("purchase", undefined, {
      url: "https://shop.test/cart",
      website: "other-site",
      type: "pageview",
      name: "forged",
    } as BeaconEventContext);

    expect(lastRequest().body).toEqual({
      website: "site-1",
      type: "event",
      name: "purchase",
      url: "https://shop.test/cart",
    });
  });

  it.each([
    ["apiKey", { websiteId: "site-1", apiKey: "" }],
    ["apiKey", { websiteId: "site-1", apiKey: "  " }],
    ["websiteId", { websiteId: " ", apiKey: "bk_secret" }],
  ])("rejects without sending when %s is missing", async (field, ids) => {
    const incomplete = createBeaconServer({
      endpoint: "https://analytics.test/x/e",
      ...ids,
    });

    await expect(incomplete.track("purchase")).rejects.toThrow(
      `${field} is missing`,
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("sends the trimmed key and website id", async () => {
    await createBeaconServer({
      websiteId: " site-1\n",
      endpoint: "https://analytics.test/x/e",
      apiKey: "bk_secret\n",
    }).track("purchase");

    const { headers, body } = lastRequest();

    expect(headers.Authorization).toBe("Bearer bk_secret");
    expect(body.website).toBe("site-1");
  });

  it("gives up after timeoutMs", async () => {
    const slow = createBeaconServer({
      websiteId: "site-1",
      endpoint: "https://analytics.test/x/e",
      apiKey: "bk_secret",
      timeoutMs: 10,
    });

    fetchMock.mockImplementationOnce(
      (_url, init) =>
        new Promise((_resolve, reject) =>
          init.signal?.addEventListener("abort", () =>
            reject(new Error("aborted")),
          ),
        ),
    );

    await expect(slow.track("purchase")).rejects.toThrow("aborted");
  });

  it("rejects when Beacon refuses the event", async () => {
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 401 }));

    await expect(beacon.track("purchase")).rejects.toThrow("HTTP 401");
  });
});
