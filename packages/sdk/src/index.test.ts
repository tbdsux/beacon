import { beforeEach, describe, expect, it, vi } from "vitest";

// Each init() patches history; restore it so instances from earlier tests stay quiet.
const pushState = history.pushState.bind(history);
const replaceState = history.replaceState.bind(history);
const post = vi.fn((_url: string, _body: string) => undefined);
const sent = () =>
  post.mock.calls.map(
    ([, body]) => JSON.parse(body) as Record<string, unknown>,
  );

// Each test gets a fresh SDK singleton.
const load = async () => {
  vi.resetModules();

  return import("./index.js");
};

beforeEach(() => {
  Object.assign(history, { pushState, replaceState });
  post.mockClear();
  vi.stubGlobal("fetch", (url: string, init: RequestInit) => {
    post(url, init.body as string);

    return Promise.resolve(new Response(null, { status: 202 }));
  });
  history.replaceState({}, "", "/start?utm_source=news");
});

describe("sdk", () => {
  it("sends to the configured endpoint and flushes calls made before init", async () => {
    const sdk = await load();

    sdk.track("early", { a: 1 });
    expect(post).not.toHaveBeenCalled();

    sdk.init({
      websiteId: "site-1",
      endpoint: "https://analytics.test/x/collect",
      outbound: true,
      downloads: true,
    });
    sdk.init({ websiteId: "ignored" });
    sdk.identify("user_1", { plan: "pro" });
    document.body.innerHTML = `
      <a id="out" href="https://other.com/x">out</a>
      <a id="file" href="/report.csv">csv</a>`;
    // Keep happy-dom from following the links.
    document.addEventListener("click", (event) => event.preventDefault());

    for (const id of ["out", "file"]) {
      document
        .getElementById(id)
        ?.dispatchEvent(
          new MouseEvent("click", { bubbles: true, cancelable: true }),
        );
    }

    expect(post.mock.calls[0]?.[0]).toBe("https://analytics.test/x/collect");
    expect(sent().map((p) => [p.type, p.name ?? null])).toEqual([
      ["pageview", null],
      ["event", "early"],
      ["identify", "identify"],
      ["outbound", "outbound"],
      ["download", "download"],
    ]);
    expect(sent()[0]).toMatchObject({
      website: "site-1",
      url: "https://example.com/start?utm_source=news",
    });
    expect(sent()[3]).toMatchObject({ id: "user_1" });
  });

  it("leaves pageviews to the router when autoPageviews is off", async () => {
    const sdk = await load();

    sdk.init({ websiteId: "site-1", autoPageviews: false });
    history.pushState({}, "", "/pricing");
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(post).not.toHaveBeenCalled();

    document.title = "Pricing";
    sdk.page();
    sdk.page();

    expect(post.mock.calls[0]?.[0]).toBe("https://example.com/x/e");
    expect(sent()).toEqual([
      expect.objectContaining({
        type: "pageview",
        url: "https://example.com/pricing",
        title: "Pricing",
      }),
    ]);

    // Next.js-style navigation: the title is cleared, then streamed in after page() runs.
    document.title = "";
    sdk.page("/");
    expect(post).toHaveBeenCalledTimes(1);

    document.title = "Home";
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(sent()[1]).toMatchObject({
      url: "https://example.com/",
      title: "Home",
    });
  });

  it("waits for a website id, and never throws into the app on bad input", async () => {
    const sdk = await load();

    sdk.init({ websiteId: "" });
    sdk.init({ websiteId: "site-1", autoPageviews: false });
    sdk.page("http://[");
    sdk.track("circular", { self: 1n } as unknown as Record<string, number>);
    sdk.page("/ok");

    expect(sent()).toEqual([
      expect.objectContaining({
        website: "site-1",
        url: "https://example.com/ok",
      }),
    ]);
  });

  it("records back/forward after the app has rendered the page's title", async () => {
    const sdk = await load();

    document.title = "Home";
    sdk.init({ websiteId: "site-1" });
    // What Back does: the URL changes (unpatched), then popstate fires.
    replaceState({}, "", "/docs");
    dispatchEvent(new PopStateEvent("popstate"));
    // The router's own popstate listener renders the page after the SDK's listener ran.
    document.title = "Docs";
    await new Promise((resolve) => setTimeout(resolve, 0));

    const docs = sent().filter((p) => p.url === "https://example.com/docs");

    expect(docs.length).toBeGreaterThan(0);
    expect(docs.map((p) => p.title)).not.toContain("Home");
  });
});
