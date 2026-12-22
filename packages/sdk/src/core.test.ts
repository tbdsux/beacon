import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  onTestFinished,
  vi,
} from "vitest";
import { type BeaconConfig, createBeacon } from "./core.js";

// Every createBeacon() patches history and adds document listeners, so each test uses its own
// website id and reads only its own events.
const pushState = history.pushState.bind(history);
const replaceState = history.replaceState.bind(history);
const post = vi.fn((_url: string, _body: string) => undefined);
let site = 0;

const start = (config: Partial<BeaconConfig> = {}) => {
  const websiteId = `site-${++site}`;
  const beacon = createBeacon({ websiteId, endpoint: "/x/e", ...config });
  const sent = () =>
    post.mock.calls
      .map(([, body]) => JSON.parse(body) as Record<string, unknown>)
      .filter((p) => p.website === websiteId);

  return { beacon, sent };
};

const tick = () => new Promise((resolve) => setTimeout(resolve, 0));
const pageviews = (sent: () => Record<string, unknown>[]) =>
  sent()
    .filter((p) => p.type === "pageview")
    .map((p) => p.url);
// Clicks that never navigate: happy-dom would otherwise follow the link and change the origin.
const click = (el: Element, init: MouseEventInit = {}, type = "click") => {
  el.addEventListener(type, (event) => event.preventDefault(), { once: true });
  el.dispatchEvent(
    new MouseEvent(type, {
      bubbles: true,
      cancelable: true,
      composed: true,
      ...init,
    }),
  );
};

// Everything except pageviews (the first one is sent automatically).
const events = (sent: () => Record<string, unknown>[]) =>
  sent().filter((p) => p.type !== "pageview");

beforeEach(() => {
  Object.assign(history, { pushState, replaceState });
  post.mockClear();
  vi.stubGlobal("fetch", (url: string, init: RequestInit) => {
    post(url, init.body as string);

    return Promise.resolve(new Response(null, { status: 202 }));
  });
  replaceState({}, "", "/");
  document.title = "Page";
  document.body.innerHTML = "";
});

afterEach(() => {
  vi.unstubAllGlobals();
  // Overrides set on document by single tests must not leak into the next one.
  Reflect.deleteProperty(document, "prerendering");
  Reflect.deleteProperty(document, "visibilityState");
});

describe("pageviews", () => {
  it("treats replaceState on the same path as a URL update, not a new page", async () => {
    replaceState({}, "", "/landing?utm_source=news&plan=pro");
    const { beacon, sent } = start();

    // Stripping UTM tags and syncing filter state.
    history.replaceState({}, "", "/landing?plan=pro");
    history.replaceState({}, "", "/landing?plan=pro&q=shoes");
    await tick();
    // The replaced URL is now the current page: no new pageview for it, and it is what a
    // back/forward cache restore records.
    beacon.page();
    dispatchEvent(Object.assign(new Event("pageshow"), { persisted: true }));
    // A redirect to another path is a navigation.
    history.replaceState({}, "", "/login");
    await tick();

    expect(pageviews(sent)).toEqual([
      "https://example.com/landing?utm_source=news&plan=pro",
      "https://example.com/landing?plan=pro&q=shoes",
      "https://example.com/login",
    ]);
  });

  it("records a router push that replaces the current entry first (Vue Router)", async () => {
    replaceState({}, "", "/search?q=a");
    const { sent } = start();
    // Vue Router's push(): replaceState(current) then pushState(to), in the same tick.
    const vuePush = async (to: string) => {
      history.replaceState({}, "", location.pathname + location.search);
      history.pushState({}, "", to);
      await tick();
    };

    await vuePush("/search?q=b");
    await vuePush("/products?page=1");
    await vuePush("/products?page=2");

    expect(pageviews(sent)).toEqual([
      "https://example.com/search?q=a",
      "https://example.com/search?q=b",
      "https://example.com/products?page=1",
      "https://example.com/products?page=2",
    ]);
  });

  it("does not count removing campaign params as a new page, even from a router", () => {
    replaceState({}, "", "/?utm_source=news&gclid=abc");
    const { beacon, sent } = start({ autoPageviews: false });

    beacon.page();
    beacon.page("/");
    beacon.page("/?ref=nav");

    expect(pageviews(sent)).toEqual([
      "https://example.com/?utm_source=news&gclid=abc",
      "https://example.com/?ref=nav",
    ]);
  });

  it("records hash routes as page paths", async () => {
    replaceState({}, "", "/app/?utm_source=news#/");
    const { beacon, sent } = start({ hashRouting: true });

    history.pushState({}, "", "#/pricing?plan=pro");
    await tick();
    // Hash routers that assign location.hash fire hashchange.
    replaceState({}, "", "/app/?utm_source=news#!/docs");
    dispatchEvent(new HashChangeEvent("hashchange"));
    await tick();
    beacon.track("cta");

    expect(pageviews(sent)).toEqual([
      "https://example.com/app/?utm_source=news",
      // The real query (UTM tags) is kept alongside the route's own.
      "https://example.com/app/pricing?plan=pro&utm_source=news",
      "https://example.com/app/docs?utm_source=news",
    ]);
    expect(sent().at(-1)).toMatchObject({
      type: "event",
      url: "https://example.com/app/docs?utm_source=news",
    });
  });

  it.each([
    ["/app#/pricing", "https://example.com/app/pricing"],
    ["/app", "https://example.com/app/"],
    ["/app#/", "https://example.com/app/"],
    ["/app/index.html#/", "https://example.com/app/"],
    ["/app/index.html#/pricing", "https://example.com/app/pricing"],
    ["/#/pricing", "https://example.com/pricing"],
  ])("maps the hash route of %s under the app's base path", (path, url) => {
    replaceState({}, "", path);
    const { sent } = start({ hashRouting: true });

    expect(pageviews(sent)).toEqual([url]);
  });

  it("keeps extra slashes in a hash route on the path, and repeated real query params", () => {
    replaceState({}, "", "/?tag=a&tag=b#//example.org/x");
    const { sent } = start({ hashRouting: true });

    expect(pageviews(sent)).toEqual([
      "https://example.com/example.org/x?tag=a&tag=b",
    ]);
  });

  it.each([
    ["/#/\\evil.com/x", "https://example.com/evil.com/x"],
    [
      "https://example.com//evil.com/#/pricing",
      "https://example.com//evil.com/pricing",
    ],
    ["/#/\\[x", "https://example.com/[x"],
  ])("keeps the hash route of %s on the site's own host", (path, url) => {
    replaceState({}, "", path);
    const { sent } = start({ hashRouting: true });

    expect(pageviews(sent)).toEqual([url]);
  });

  it("records only where a chain of replaceState redirects ends", async () => {
    replaceState({}, "", "/");
    const { sent } = start();

    history.replaceState({}, "", "/login");
    history.replaceState({}, "", "/login/sso");
    await tick();

    expect(pageviews(sent)).toEqual([
      "https://example.com/",
      "https://example.com/login/sso",
    ]);
  });

  it("does not give a page still waiting for its title the next page's title", async () => {
    const { beacon, sent } = start({ autoPageviews: false });

    beacon.page("/a");
    // Next.js-style: the title is cleared on navigation, and a second one starts before it arrives.
    document.title = "";
    beacon.page("/b");
    beacon.page("/c");
    document.title = "C";
    await tick();

    expect(sent().map((p) => [p.url, p.title])).toEqual([
      ["https://example.com/a", "Page"],
      ["https://example.com/b", ""],
      ["https://example.com/c", "C"],
    ]);
  });

  it("does not give a page still waiting for its title the title of a route rendered next", async () => {
    const { beacon, sent } = start({ autoPageviews: false });

    beacon.page("/a");
    document.title = "";
    pushState({}, "", "/b");
    beacon.page();
    // The next route is open and has its title before the router calls page() for it.
    pushState({}, "", "/c");
    document.title = "C";
    await tick();
    beacon.page();

    expect(sent().map((p) => [p.url, p.title])).toEqual([
      ["https://example.com/a", "Page"],
      ["https://example.com/b", ""],
      ["https://example.com/c", "C"],
    ]);
  });

  it("sends nothing and patches nothing for a browser that opted out", () => {
    replaceState({}, "", "/#beacon-ignore=true");
    onTestFinished(() => localStorage.removeItem("beacon.ignore"));
    const { beacon, sent } = start({ outbound: true });

    beacon.track("cta");

    expect(sent()).toEqual([]);
    // Still the original that beforeEach restored.
    expect(Reflect.get(history, "pushState")).toBe(pushState);
  });

  it("leaves the hash alone without hashRouting", () => {
    replaceState({}, "", "/app#/pricing");
    const { sent } = start();

    expect(pageviews(sent)).toEqual(["https://example.com/app#/pricing"]);
  });

  it("records the page again when it is restored from the back/forward cache", () => {
    const { beacon, sent } = start({ autoPageviews: false });

    beacon.page("/virtual/step-2");
    dispatchEvent(Object.assign(new Event("pageshow"), { persisted: true }));
    dispatchEvent(Object.assign(new Event("pageshow"), { persisted: false }));

    expect(pageviews(sent)).toEqual([
      "https://example.com/virtual/step-2",
      "https://example.com/virtual/step-2",
    ]);
  });

  it("holds events from a prerendered page until the visitor opens it", () => {
    Object.defineProperty(document, "prerendering", {
      value: true,
      configurable: true,
    });
    const { sent } = start();

    expect(sent()).toEqual([]);

    Object.defineProperty(document, "prerendering", {
      value: false,
      configurable: true,
    });
    document.dispatchEvent(new Event("prerenderingchange"));
    document.dispatchEvent(new Event("prerenderingchange"));

    expect(pageviews(sent)).toEqual(["https://example.com/"]);
  });
});

describe("clicks", () => {
  it("ignores an empty data-beacon-event and keeps any prop name", () => {
    const { sent } = start();

    document.body.innerHTML = `
      <button id="empty" data-beacon-event="">x</button>
      <button id="cta" data-beacon-event="cta" data-beacon-prop-__proto__="p">y</button>`;
    click(document.getElementById("empty")!);
    click(document.getElementById("cta")!);

    expect(events(sent)).toEqual([
      expect.objectContaining({ name: "cta", props: { ["__proto__"]: "p" } }),
    ]);
    expect(
      Object.keys(events(sent)[0]?.props as Record<string, string>),
    ).toEqual(["__proto__"]);
  });

  it("tracks middle clicks on links but not right clicks, and no tagged events", () => {
    const { sent } = start({ outbound: true });

    document.body.innerHTML = `<a href="https://other.com/x" data-beacon-event="cta">out</a>`;
    const link = document.querySelector("a")!;

    click(link, { button: 1 }, "auxclick");
    click(link, { button: 2 }, "auxclick");

    expect(events(sent).map((p) => p.type)).toEqual(["outbound"]);
  });

  it("counts same-origin <a download> as a download whatever its extension", () => {
    const { sent } = start({ downloads: true, outbound: true });

    document.body.innerHTML = `
      <a id="export" href="/export?id=1" download>export</a>
      <a id="foreign" href="https://other.com/file" download>foreign</a>`;
    click(document.getElementById("export")!);
    click(document.getElementById("foreign")!);

    expect(
      events(sent).map((p) => [p.type, (p.props as { url: string }).url]),
    ).toEqual([
      ["download", "https://example.com/export?id=1"],
      ["outbound", "https://other.com/file"],
    ]);
  });

  it("sees links and tagged elements inside open shadow roots", () => {
    const { sent } = start({ outbound: true });
    const host = document.createElement("x-card");
    const root = host.attachShadow({ mode: "open" });

    document.body.append(host);
    root.innerHTML = `
      <a href="https://other.com/docs"><span>docs</span></a>
      <button data-beacon-event="cta" data-beacon-prop-where="card">go</button>`;

    // As a browser delivers it to document listeners: event.target is retargeted to the host,
    // and only composedPath() still starts inside the shadow root.
    for (const inner of [
      root.querySelector("span")!,
      root.querySelector("button")!,
    ]) {
      const event = new MouseEvent("click", {
        bubbles: true,
        cancelable: true,
      });
      // happy-dom walks composedPath() to dispatch, so the path runs on up to window.
      const path = [
        inner,
        ...ancestors(inner),
        root,
        host,
        document.body,
        document.documentElement,
        document,
        window,
      ];

      Object.defineProperty(event, "composedPath", { value: () => path });
      event.preventDefault();
      host.dispatchEvent(event);
    }

    expect(events(sent).map((p) => [p.type, p.name])).toEqual([
      ["outbound", "outbound"],
      ["event", "cta"],
    ]);
    expect(events(sent)[1]).toMatchObject({ props: { where: "card" } });
  });
});

// The element's ancestors up to (not including) its shadow root.
function ancestors(el: Element) {
  const list: Element[] = [];

  for (let node = el.parentElement; node; node = node.parentElement) {
    list.push(node);
  }

  return list;
}

describe("web vitals", () => {
  // A PerformanceObserver that lets the test deliver entries now, or queue them for takeRecords().
  const deliver = new Map<string, (entries: PerformanceEntry[]) => void>();
  const queued = new Map<string, PerformanceEntry[]>();
  const stubObserver = (supportedEntryTypes: string[]) =>
    vi.stubGlobal(
      "PerformanceObserver",
      class {
        static supportedEntryTypes = supportedEntryTypes;
        type = "";

        constructor(
          private callback: (list: {
            getEntries(): PerformanceEntry[];
          }) => void,
        ) {}

        deliverTo = (entries: PerformanceEntry[]) =>
          this.callback({ getEntries: () => entries });

        observe({ type }: { type: string }) {
          this.type = type;
          deliver.set(type, this.deliverTo);
        }

        takeRecords() {
          // Beacons from earlier tests still listen: queued entries are only the newest observer's.
          if (deliver.get(this.type) !== this.deliverTo) {
            return [];
          }

          const entries = queued.get(this.type) ?? [];

          queued.delete(this.type);

          return entries;
        }
      },
    );

  beforeEach(() => {
    deliver.clear();
    queued.clear();
  });

  const hide = () => {
    Object.defineProperty(document, "visibilityState", {
      value: "hidden",
      configurable: true,
    });
    dispatchEvent(new Event("visibilitychange"));
  };

  const vitalsOf = (sent: () => Record<string, unknown>[]) =>
    sent().find((p) => p.type === "vitals");

  it("reports good scores and files them under the page that loaded", async () => {
    stubObserver([
      "largest-contentful-paint",
      "layout-shift",
      "event",
      "first-input",
    ]);
    replaceState({}, "", "/landing");
    const { sent } = start({ webVitals: true });

    // A quick first interaction (under the 40ms "event" threshold) and no layout shifts.
    deliver.get("first-input")?.([{ duration: 16 } as PerformanceEntry]);
    history.pushState({}, "", "/pricing");
    await tick();
    hide();

    expect(vitalsOf(sent)).toMatchObject({
      url: "https://example.com/landing",
      props: { CLS: 0, INP: 16 },
    });
  });

  it("files vitals under the router's first page, after a redirect", () => {
    stubObserver(["layout-shift"]);
    replaceState({}, "", "/");
    const { beacon, sent } = start({ webVitals: true, autoPageviews: false });

    // The router redirects before it records its first page.
    replaceState({}, "", "/dashboard");
    beacon.page();
    hide();

    expect(vitalsOf(sent)).toMatchObject({
      url: "https://example.com/dashboard",
    });
  });

  it("includes layout shifts still queued when the page is hidden", () => {
    stubObserver(["layout-shift"]);
    const { sent } = start({ webVitals: true });

    queued.set("layout-shift", [
      {
        startTime: 100,
        value: 0.3,
        hadRecentInput: false,
      } as unknown as PerformanceEntry,
    ]);
    hide();

    expect(vitalsOf(sent)).toMatchObject({ props: { CLS: 0.3 } });
  });

  it("reports CLS and INP again when they grow after the page was hidden", () => {
    stubObserver([
      "largest-contentful-paint",
      "layout-shift",
      "event",
      "first-input",
    ]);
    const { sent } = start({ webVitals: true });

    deliver.get("largest-contentful-paint")?.([
      { startTime: 12 } as PerformanceEntry,
    ]);
    deliver.get("first-input")?.([{ duration: 16 } as PerformanceEntry]);
    hide();

    // The visitor comes back: a late LCP candidate (ignored), a layout shift and a slow interaction.
    Reflect.deleteProperty(document, "visibilityState");
    dispatchEvent(new Event("visibilitychange"));
    deliver.get("largest-contentful-paint")?.([
      { startTime: performance.now() + 5 } as PerformanceEntry,
    ]);
    deliver.get("layout-shift")?.([
      {
        startTime: 9000,
        value: 0.2,
        hadRecentInput: false,
      } as unknown as PerformanceEntry,
    ]);
    // Entries without an interactionId (pointerover, mouseover...) are not interactions.
    deliver.get("event")?.([
      { interactionId: 0, duration: 900 },
      { interactionId: 7, duration: 300 },
    ] as unknown as PerformanceEntry[]);
    hide();
    // Hidden again with nothing new: nothing to send.
    hide();

    const reports = sent().filter((p) => p.type === "vitals");

    expect(reports).toHaveLength(2);
    expect(reports[0]).toMatchObject({
      props: { LCP: 12, CLS: 0, INP: 16 },
    });
    expect(reports[1]?.props).toEqual({ CLS: 0.2, INP: 300 });
    expect(reports[0]?.load).toMatch(/^[0-9a-f]{16}$/);
    expect(reports[1]?.load).toBe(reports[0]?.load);
  });

  it("ignores LCP from a page opened in a background tab", () => {
    stubObserver(["largest-contentful-paint", "layout-shift"]);
    Object.defineProperty(document, "visibilityState", {
      value: "hidden",
      configurable: true,
    });
    const { sent } = start({ webVitals: true });

    // Painted when the visitor switched to the tab: the wait is not page speed. One entry arrives
    // now, the other is still queued when the tab is hidden.
    deliver.get("largest-contentful-paint")?.([
      { startTime: 12 } as PerformanceEntry,
    ]);
    queued.set("largest-contentful-paint", [
      { startTime: 14 } as PerformanceEntry,
    ]);
    hide();

    expect(vitalsOf(sent)?.props).toEqual({ CLS: 0 });
  });

  it("ignores LCP painted after a hide that happened before Beacon started", () => {
    stubObserver(["largest-contentful-paint"]);
    // The visitor switched away at 5ms and came back before hydration started Beacon.
    const getEntriesByType = performance.getEntriesByType.bind(performance);
    const spy = vi
      .spyOn(performance, "getEntriesByType")
      .mockImplementation((type) =>
        type === "visibility-state"
          ? [{ name: "hidden", startTime: 5 } as PerformanceEntry]
          : getEntriesByType(type),
      );

    onTestFinished(() => spy.mockRestore());
    const { sent } = start({ webVitals: true });

    deliver.get("largest-contentful-paint")?.([
      { startTime: 3 },
      { startTime: 12 },
    ] as PerformanceEntry[]);
    hide();

    expect(vitalsOf(sent)?.props).toEqual({ LCP: 3 });
  });

  it("counts LCP and TTFB from when a prerendered page is shown", () => {
    stubObserver(["largest-contentful-paint"]);
    // activationStart stays 0 until the page is activated.
    const navigation = { responseStart: 50, activationStart: 0 };
    const getEntriesByType = performance.getEntriesByType.bind(performance);
    const spy = vi
      .spyOn(performance, "getEntriesByType")
      .mockImplementation((type) =>
        type === "navigation"
          ? [navigation as unknown as PerformanceEntry]
          : getEntriesByType(type),
      );

    onTestFinished(() => spy.mockRestore());
    Object.defineProperty(document, "visibilityState", {
      value: "hidden",
      configurable: true,
    });
    Object.defineProperty(document, "prerendering", {
      value: true,
      configurable: true,
    });
    const { sent } = start({ webVitals: true });

    deliver.get("largest-contentful-paint")?.([
      { startTime: 12 } as PerformanceEntry,
    ]);
    // The visitor opens the page: becoming visible is not a hide.
    Reflect.deleteProperty(document, "visibilityState");
    Object.defineProperty(document, "prerendering", {
      value: false,
      configurable: true,
    });
    navigation.activationStart = 40;
    document.dispatchEvent(new Event("prerenderingchange"));
    dispatchEvent(new Event("visibilitychange"));
    const painted = performance.now() + 1;

    deliver.get("largest-contentful-paint")?.([
      { startTime: painted } as PerformanceEntry,
    ]);
    hide();

    expect(vitalsOf(sent)?.props).toEqual({ LCP: painted - 40, TTFB: 10 });
  });

  it("counts an LCP painted while prerendering from activation", () => {
    stubObserver(["largest-contentful-paint"]);
    const navigation = { responseStart: 50, activationStart: 0 };
    const getEntriesByType = performance.getEntriesByType.bind(performance);
    const spy = vi
      .spyOn(performance, "getEntriesByType")
      .mockImplementation((type) =>
        type === "navigation"
          ? [navigation as unknown as PerformanceEntry]
          : getEntriesByType(type),
      );

    onTestFinished(() => spy.mockRestore());
    Object.defineProperty(document, "prerendering", {
      value: true,
      configurable: true,
    });
    const { sent } = start({ webVitals: true });

    // The hero paints while prerendering; nothing larger paints once the page is shown.
    deliver.get("largest-contentful-paint")?.([
      { startTime: 12 } as PerformanceEntry,
    ]);
    Object.defineProperty(document, "prerendering", {
      value: false,
      configurable: true,
    });
    navigation.activationStart = 40;
    document.dispatchEvent(new Event("prerenderingchange"));
    hide();

    expect(vitalsOf(sent)?.props).toEqual({ LCP: 0, TTFB: 10 });
  });

  it("counts LCP and TTFB from activation, and skips a TTFB of 0", () => {
    stubObserver(["largest-contentful-paint"]);
    const getEntriesByType = performance.getEntriesByType.bind(performance);
    let navigation = { responseStart: 50, activationStart: 30 };
    const spy = vi
      .spyOn(performance, "getEntriesByType")
      .mockImplementation((type) =>
        type === "navigation"
          ? [navigation as unknown as PerformanceEntry]
          : getEntriesByType(type),
      );

    onTestFinished(() => spy.mockRestore());
    const prerendered = start({ webVitals: true });

    deliver.get("largest-contentful-paint")?.([
      { startTime: 100 } as PerformanceEntry,
    ]);
    hide();
    navigation = { responseStart: 0, activationStart: 0 };
    const cached = start({ webVitals: true });

    hide();

    expect(vitalsOf(prerendered.sent)?.props).toEqual({ LCP: 70, TTFB: 20 });
    expect(vitalsOf(cached.sent)).toBeUndefined();
  });

  it("reports on pagehide too, without sending the same values twice", () => {
    stubObserver(["layout-shift"]);
    const { sent } = start({ webVitals: true });

    const reports = () => sent().filter((p) => p.type === "vitals");

    dispatchEvent(new Event("pagehide"));
    expect(reports()).toEqual([expect.objectContaining({ props: { CLS: 0 } })]);

    hide();
    expect(reports()).toHaveLength(1);
  });

  it("starts a new page load after a back/forward cache restore", () => {
    stubObserver(["layout-shift", "event"]);
    replaceState({}, "", "/landing");
    const { beacon, sent } = start({ webVitals: true, autoPageviews: false });
    const shift = (startTime: number, value: number) =>
      ({
        startTime,
        value,
        hadRecentInput: false,
      }) as unknown as PerformanceEntry;

    beacon.page();
    deliver.get("layout-shift")?.([shift(100, 0.3)]);
    deliver.get("event")?.([
      { interactionId: 1, duration: 500 },
    ] as unknown as PerformanceEntry[]);
    beacon.page("/next");
    hide();
    // Restored on /next: a fresh CLS window and INP, filed under /next with a new load id.
    Reflect.deleteProperty(document, "visibilityState");
    dispatchEvent(Object.assign(new Event("pageshow"), { persisted: true }));
    deliver.get("layout-shift")?.([shift(9000, 0.1)]);
    hide();

    const [before, after] = sent().filter((p) => p.type === "vitals");

    expect(before).toMatchObject({
      url: "https://example.com/landing",
      props: { CLS: 0.3, INP: 500 },
    });
    expect(after).toMatchObject({
      url: "https://example.com/next",
      props: { CLS: 0.1 },
    });
    expect(after?.load).not.toBe(before?.load);
  });

  it("measures CLS as the largest burst of shifts (session windows)", () => {
    stubObserver(["layout-shift"]);
    const { sent } = start({ webVitals: true });
    const shift = (startTime: number, value: number) =>
      ({
        startTime,
        value,
        hadRecentInput: false,
      }) as unknown as PerformanceEntry;

    // Two shifts within a second form one window (0.2); a shift 2.4s later starts another.
    deliver.get("layout-shift")?.([
      shift(100, 0.1),
      shift(600, 0.1),
      shift(3000, 0.05),
    ]);
    hide();
    // Steady small shifts: a window ends after 5s (0.175, then 0.1), so CLS stays 0.2 and the
    // next hide has nothing new to send.
    deliver.get("layout-shift")?.(
      Array.from({ length: 11 }, (_, i) => shift(4000 + i * 800, 0.025)),
    );
    hide();

    const reports = sent().filter((p) => p.type === "vitals");

    expect(reports).toHaveLength(1);
    expect(reports[0]?.props).toEqual({ CLS: 0.2 });
  });

  it("sends no CLS where layout shifts can't be observed (Safari, Firefox)", () => {
    stubObserver(["largest-contentful-paint", "event", "first-input"]);
    const { sent } = start({ webVitals: true });

    deliver.get("largest-contentful-paint")?.([
      { startTime: 12 } as PerformanceEntry,
    ]);
    hide();

    expect(vitalsOf(sent)?.props).toEqual({ LCP: 12 });
  });

  describe("causes", () => {
    const entry = (fields: Record<string, unknown>) =>
      ({ startTime: 1, ...fields }) as unknown as PerformanceEntry;
    const causesOf = (sent: () => Record<string, unknown>[]) =>
      vitalsOf(sent)?.causes;

    it("names the element, the image without its query and the input type", () => {
      stubObserver(["largest-contentful-paint", "layout-shift", "event"]);
      document.body.innerHTML = `
        <main>
          <section class="intro"></section>
          <section class="promo css-1x2y3z"><img class="hero lazy extra"></section>
        </main>
        <div id="cookie-bar"><p>Hello <b>you</b></p></div>
        <form id="signup"><input value="secret" type="email"></form>`;
      const { sent } = start({ webVitals: true });

      deliver.get("largest-contentful-paint")?.([
        entry({
          element: document.querySelector("img"),
          url: "https://cdn.example.com/hero.webp?sig=secret#x",
        }),
      ]);
      deliver.get("layout-shift")?.([
        entry({
          value: 0.2,
          hadRecentInput: false,
          // A source removed from the page has no node; a text node is named by its element.
          sources: [
            { node: null },
            { node: document.querySelector("p")?.firstChild },
          ],
        }),
      ]);
      deliver.get("event")?.([
        entry({
          name: "keydown",
          interactionId: 1,
          duration: 300,
          target: document.querySelector("input"),
        }),
      ]);
      hide();

      expect(causesOf(sent)).toEqual({
        LCP: {
          target: "main > section.promo:nth-of-type(2) > img.hero.lazy",
          url: "https://cdn.example.com/hero.webp",
        },
        CLS: { target: "div#cookie-bar > p" },
        INP: { target: "form#signup > input", type: "keyboard" },
      });
      expect(JSON.stringify(vitalsOf(sent))).not.toMatch(/secret|Hello|you/);
    });

    it("prefers data-beacon-label, on the element or around it", () => {
      stubObserver(["largest-contentful-paint", "event"]);
      document.body.innerHTML = `
        <div data-beacon-label="Hero"><img></div>
        <button data-beacon-label="Apply coupon"><span>Apply</span></button>`;
      const { sent } = start({ webVitals: true });

      deliver.get("largest-contentful-paint")?.([
        entry({
          element: document.querySelector("img"),
          url: "data:image/png;base64,AAAA",
        }),
      ]);
      deliver.get("event")?.([
        entry({
          name: "pointerup",
          interactionId: 1,
          duration: 80,
          target: document.querySelector("span"),
        }),
      ]);
      hide();

      expect(causesOf(sent)).toEqual({
        LCP: { target: "Hero" },
        INP: { target: "Apply coupon", type: "pointer" },
      });
    });

    it("keeps names of elements that are gone when the page is hidden", () => {
      stubObserver(["largest-contentful-paint", "event"]);
      document.body.innerHTML = `<img class="hero"><button id="close"></button>`;
      const { sent } = start({ webVitals: true });
      const button = document.querySelector("button")!;

      deliver.get("largest-contentful-paint")?.([
        entry({ element: document.querySelector("img"), url: "" }),
      ]);
      const press = new Event("pointerdown", { bubbles: true });

      button.dispatchEvent(press);
      // The click handler closed the dialog, so the browser reports no target.
      document.body.innerHTML = "";
      deliver.get("event")?.([
        entry({
          name: "click",
          startTime: press.timeStamp + 1,
          interactionId: 1,
          duration: 250,
          target: null,
        }),
      ]);
      hide();

      expect(causesOf(sent)).toEqual({
        LCP: { target: "html > body > img.hero" },
        INP: { target: "button#close", type: "pointer" },
      });
    });

    it("keeps the cause of the worst value, and starts over on a restore", () => {
      stubObserver(["layout-shift", "event"]);
      document.body.innerHTML = `<i id="ad"></i><i id="banner"></i><i id="chat"></i>`;
      const { sent } = start({ webVitals: true });
      const shift = (startTime: number, value: number, id: string) =>
        entry({
          startTime,
          value,
          hadRecentInput: false,
          sources: [{ node: document.getElementById(id) }],
        });
      const press = (duration: number, id: string) =>
        entry({
          name: "click",
          interactionId: 1,
          duration,
          target: document.getElementById(id),
        });

      // The banner moved most in the worst burst; the later, smaller burst does not count.
      deliver.get("layout-shift")?.([
        shift(100, 0.05, "ad"),
        shift(300, 0.2, "banner"),
        shift(500, 0.04, "chat"),
        shift(9000, 0.1, "chat"),
      ]);
      deliver.get("event")?.([press(300, "banner"), press(120, "ad")]);
      hide();
      Reflect.deleteProperty(document, "visibilityState");
      dispatchEvent(Object.assign(new Event("pageshow"), { persisted: true }));
      deliver.get("layout-shift")?.([shift(20_000, 0.01, "ad")]);
      hide();

      expect(
        sent()
          .filter((p) => p.type === "vitals")
          .map((p) => p.causes),
      ).toEqual([
        {
          CLS: { target: "i#banner" },
          INP: { target: "i#banner", type: "pointer" },
        },
        { CLS: { target: "i#ad" } },
      ]);
    });

    it("keeps names short, dropping the far end first", () => {
      stubObserver(["largest-contentful-paint"]);
      const long = "x".repeat(29);
      const tag = `x-${"y".repeat(60)}`;

      document.body.innerHTML = `<${tag} class="${long}"><${tag} class="${long}"><${tag} class="${long}"></${tag}></${tag}></${tag}>`;
      const { sent } = start({ webVitals: true });

      deliver.get("largest-contentful-paint")?.([
        entry({ element: document.querySelector(`${tag} ${tag} ${tag}`) }),
      ]);
      hide();

      const { target } = (causesOf(sent) as { LCP: { target: string } }).LCP;

      expect(target).toHaveLength(200);
      expect(target.endsWith(`> ${tag}.${long}`)).toBe(true);
    });
  });
});
