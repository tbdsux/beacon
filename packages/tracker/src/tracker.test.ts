import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { gzipSync } from "node:zlib";
import { describe, expect, it, vi } from "vitest";

const code = readFileSync(
  resolve(import.meta.dirname, "../dist/tracker.js"),
  "utf8",
);

describe("tracker", () => {
  it("stays under the 4.5 KB gzip budget", () => {
    expect(gzipSync(code).length).toBeLessThan(4608);
  });

  it("tracks pageviews, queued calls, SPA navigations and clicks", async () => {
    const post = vi.fn((_url: string, _body: string) => undefined);

    vi.stubGlobal("fetch", (url: string, init: RequestInit) => {
      post(url, init.body as string);

      return Promise.resolve(new Response(null, { status: 202 }));
    });

    const script = document.createElement("script");

    script.src = "https://analytics.test/x/s.js";
    script.dataset.websiteId = "site-1";
    script.dataset.outbound = "true";
    script.dataset.forms = "true";
    script.dataset.errors = "true";
    Object.defineProperty(document, "currentScript", {
      value: script,
      configurable: true,
    });
    (window as unknown as { beacon: unknown }).beacon = {
      q: [["trak", "typo"], ["track", "early", { a: 1 }], ["notFound"]],
    };

    // eslint-disable-next-line @typescript-eslint/no-implied-eval -- executes the built bundle under test
    (new Function(code) as () => void)();

    history.pushState({}, "", "/next");
    await new Promise((resolve) => setTimeout(resolve, 0));
    document.body.innerHTML = `
      <a id="out" href="https://other.com/x">out</a>
      <button id="cta" data-beacon-event="signup" data-beacon-prop-plan="pro">Go</button>
      <form id="contact"></form>`;
    document
      .getElementById("out")
      ?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    document
      .getElementById("cta")
      ?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    document
      .getElementById("contact")
      ?.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    window.dispatchEvent(new ErrorEvent("error", { message: "boom" }));

    const calls = post.mock.calls as unknown as [string, string][];
    const sent = calls.map(
      ([, body]) => JSON.parse(body) as Record<string, unknown>,
    );

    expect(calls[0]?.[0]).toBe(
      "https://analytics.test/x/__BEACON_EVENT_PATH__",
    );
    expect(sent.map((p) => [p.type, p.name ?? null])).toEqual([
      ["pageview", null],
      ["event", "early"],
      ["notFound", "not_found"],
      ["pageview", null],
      ["outbound", "outbound"],
      ["event", "signup"],
      ["form", "form_submit"],
      ["error", null],
    ]);
    expect(sent[0]).toMatchObject({
      website: "site-1",
      url: "https://example.com/start?utm_source=news",
    });
    expect(sent[3]).toMatchObject({
      url: "https://example.com/next",
      referrer: "",
    });
    expect(sent[5]).toMatchObject({ props: { plan: "pro" } });
    expect(sent[6]).toMatchObject({ props: { form: "contact" } });
    expect(sent[7]).toMatchObject({ error: { message: "boom" } });
  });

  it("records hash routes as page paths with data-hash-routing", () => {
    const post = vi.fn((_url: string, _body: string) => undefined);

    vi.stubGlobal("fetch", (url: string, init: RequestInit) => {
      post(url, init.body as string);

      return Promise.resolve(new Response(null, { status: 202 }));
    });
    history.replaceState({}, "", "/app/#/pricing");

    const script = document.createElement("script");

    script.src = "https://analytics.test/x/s.js";
    script.dataset.websiteId = "site-2";
    script.dataset.hashRouting = "true";
    Object.defineProperty(document, "currentScript", {
      value: script,
      configurable: true,
    });

    // eslint-disable-next-line @typescript-eslint/no-implied-eval -- executes the built bundle under test
    (new Function(code) as () => void)();

    const calls = post.mock.calls as unknown as [string, string][];

    expect(
      calls.map(([, body]) => JSON.parse(body) as Record<string, unknown>),
    ).toMatchObject([
      // The first test's outbound click navigated happy-dom to another origin.
      { website: "site-2", url: `${location.origin}/app/pricing` },
    ]);
  });

  it("finds its module tag when loaded as a module (no currentScript)", () => {
    const post = vi.fn((_url: string, _body: string) => undefined);

    vi.stubGlobal("fetch", (url: string, init: RequestInit) => {
      post(url, init.body as string);

      return Promise.resolve(new Response(null, { status: 202 }));
    });
    Object.defineProperty(document, "currentScript", {
      value: null,
      configurable: true,
    });
    // Another vendor's classic tag with the same attribute comes first. Scripts set through
    // innerHTML never run, so the module tag stands in for one that already ran.
    document.head.innerHTML = `
      <script data-website-id="other">/* inline */</script>
      <script defer src="https://other.test/script.js" data-website-id="other"></script>
      <script type="module" src="https://analytics.test/x/s.js" data-website-id="site-3"></script>`;

    // eslint-disable-next-line @typescript-eslint/no-implied-eval -- executes the built bundle under test
    (new Function(code) as () => void)();

    expect(post.mock.calls).toEqual([
      [
        "https://analytics.test/x/__BEACON_EVENT_PATH__",
        expect.stringContaining('"website":"site-3"'),
      ],
    ]);
  });
});
