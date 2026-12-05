// @vitest-environment node
// Server code: Node's Request keeps headers a browser's (and happy-dom's) would refuse to set.
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  type BeaconEventContext,
  createBeaconServer,
  forwardedFor,
  proxyBeacon,
} from "./server.js";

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

describe("proxyBeacon", () => {
  const config = {
    endpoint: "https://analytics.test/x/e",
    apiKey: "bk_secret\n",
    clientIp: "203.0.113.7",
  };
  const body = JSON.stringify({ website: "site-1", type: "pageview" });
  const browserRequest = (headers: Record<string, string> = {}) =>
    new Request("https://shop.test/api/beacon", {
      method: "POST",
      body,
      headers: {
        "content-type": "text/plain;charset=UTF-8",
        "user-agent": "Mozilla/5.0 Chrome/131",
        "accept-language": "de-DE,de;q=0.9",
        origin: "https://shop.test",
        "sec-gpc": "1",
        cookie: "session=secret",
        "x-forwarded-for": "6.6.6.6, 203.0.113.9",
        ...headers,
      },
    });
  const forwarded = async () => {
    const [url, init] = fetchMock.mock.calls.at(-1)!;

    return {
      url,
      headers: Object.fromEntries(new Headers(init.headers)),
      body: await new Response(init.body).text(),
    };
  };

  const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);

  it("forwards the browser's event and headers with the key and visitor IP", async () => {
    const response = await proxyBeacon(browserRequest(), config);

    expect(response.status).toBe(202);
    expect(await forwarded()).toEqual({
      url: "https://analytics.test/x/e",
      body,
      headers: {
        authorization: "Bearer bk_secret",
        "beacon-forwarded-for": "203.0.113.7",
        "content-type": "text/plain;charset=UTF-8",
        "user-agent": "Mozilla/5.0 Chrome/131",
        "accept-language": "de-DE,de;q=0.9",
        origin: "https://shop.test",
        "sec-gpc": "1",
      },
    });
  });

  it("sends an empty user agent and language when the browser sent none", async () => {
    // Left out, the runtime's own ("node", "*") would be taken for the visitor's.
    await proxyBeacon(
      new Request("https://shop.test/api/beacon", { method: "POST", body }),
      config,
    );

    const { headers } = await forwarded();

    expect(headers["user-agent"]).toBe("");
    expect(headers["accept-language"]).toBe("");
  });

  // Every way of having no IP: left out, undefined, null, blank.
  const { clientIp: _, ...noIp } = config;
  const noIpConfigs = [
    noIp,
    { ...noIp, clientIp: undefined },
    { ...noIp, clientIp: null },
    { ...noIp, clientIp: " " },
  ];

  it("reads the visitor IP from x-forwarded-for only through forwardedFor", async () => {
    expect(forwardedFor(browserRequest())).toBe("203.0.113.9");
    expect(
      forwardedFor(browserRequest({ "x-forwarded-for": "6.6.6.6, " })),
    ).toBe(undefined);
    expect(forwardedFor(new Request("https://shop.test/"))).toBe(undefined);

    for (const noIpConfig of noIpConfigs) {
      await proxyBeacon(browserRequest(), noIpConfig);
      expect((await forwarded()).headers["beacon-forwarded-for"]).toBe(
        "unknown",
      );
    }
  });

  it.each(noIpConfigs)(
    "warns once when it has no visitor IP (%o)",
    async (noIpConfig) => {
      vi.resetModules();
      const fresh = await import("./server.js");

      warn.mockClear();
      await fresh.proxyBeacon(browserRequest(), config);
      expect(warn).not.toHaveBeenCalled();

      await fresh.proxyBeacon(browserRequest(), noIpConfig);
      await fresh.proxyBeacon(browserRequest(), noIpConfig);
      expect(warn).toHaveBeenCalledOnce();
      expect(warn.mock.calls[0]?.[0]).toContain("no visitor IP");
    },
  );

  it("answers with Beacon's status", async () => {
    fetchMock.mockResolvedValueOnce(new Response("forbidden", { status: 403 }));

    const response = await proxyBeacon(browserRequest(), config);

    expect(response.status).toBe(403);
    expect(await response.text()).toBe("");
  });

  it.each([
    ["apiKey", { ...config, apiKey: " " }],
    ["endpoint", { ...config, endpoint: "" }],
  ])("answers 500 without sending when %s is missing", async (field, bad) => {
    const response = await proxyBeacon(browserRequest(), bad);

    expect(response.status).toBe(500);
    expect(await response.text()).toContain(`${field} is missing`);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("answers 502 when Beacon is unreachable or too slow", async () => {
    fetchMock.mockRejectedValueOnce(new TypeError("fetch failed"));
    expect((await proxyBeacon(browserRequest(), config)).status).toBe(502);

    fetchMock.mockImplementationOnce(
      (_url, init) =>
        new Promise((_resolve, reject) =>
          init.signal?.addEventListener("abort", () =>
            reject(new Error("aborted")),
          ),
        ),
    );
    expect(
      (await proxyBeacon(browserRequest(), { ...config, timeoutMs: 10 }))
        .status,
    ).toBe(502);
  });
});
