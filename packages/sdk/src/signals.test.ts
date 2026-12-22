import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { type BeaconConfig, createBeacon } from "./core.js";

type Payload = Record<string, unknown>;

interface Engagement {
  time: number;
  scroll: number;
  first: boolean;
  age: number;
}

// createBeacon() adds listeners that outlive a test, so each test reads only its own site's events.
const pushState = history.pushState.bind(history);
const replaceState = history.replaceState.bind(history);
const post = vi.fn((_body: string) => undefined);
const root = document.documentElement;
let site = 0;
let focused = true;

function start(config: Partial<BeaconConfig> = {}) {
  const websiteId = `signals-${++site}`;
  const beacon = createBeacon({ websiteId, ...config });
  const sent = (type?: string) =>
    post.mock.calls
      .map(([body]) => JSON.parse(body) as Payload)
      .filter((p) => p.website === websiteId && (!type || p.type === type));
  const engagement = () =>
    sent("engagement").map((p) => p.engagement as Engagement);

  return { beacon, sent, engagement };
}

/** happy-dom has no layout: a window 1,000 px high, scrolled to `top` on a page of `height`. */
function layout(top: number, height: number) {
  for (const [name, value] of Object.entries({
    scrollTop: top,
    clientHeight: 1000,
    scrollHeight: height,
  })) {
    Object.defineProperty(root, name, { value, configurable: true });
  }
}

function setVisible(state: "visible" | "hidden") {
  Object.defineProperty(document, "visibilityState", {
    value: state,
    configurable: true,
  });
  document.dispatchEvent(new Event("visibilitychange", { bubbles: true }));
}

const setFocus = (value: boolean) => {
  focused = value;
  window.dispatchEvent(new Event(value ? "focus" : "blur"));
};

const scroll = () => document.dispatchEvent(new Event("scroll"));
const seconds = (n: number) => vi.advanceTimersByTime(n * 1000);
const restore = () =>
  window.dispatchEvent(
    Object.assign(new Event("pageshow"), { persisted: true }),
  );

beforeEach(() => {
  vi.useFakeTimers();
  Object.assign(history, { pushState, replaceState });
  post.mockClear();
  vi.stubGlobal("fetch", (_url: string, init: RequestInit) => {
    post(init.body as string);

    return Promise.resolve(new Response(null, { status: 202 }));
  });
  focused = true;
  vi.spyOn(document, "hasFocus").mockImplementation(() => focused);
  layout(0, 4000);
  setVisible("visible");
  replaceState({}, "", "/start");
  document.title = "Page";
  document.body.innerHTML = "";
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  Reflect.deleteProperty(document, "prerendering");
  Reflect.deleteProperty(document, "visibilityState");
});

describe("engagement", () => {
  it("reports the time and scroll depth of a one-page visit when it ends", () => {
    const { sent, engagement } = start();

    seconds(20);
    layout(1000, 4000);
    scroll();
    layout(500, 4000);
    scroll();
    seconds(10);
    setVisible("hidden");
    window.dispatchEvent(new Event("pagehide"));

    expect(engagement()).toEqual([
      { time: 30_000, scroll: 50, first: true, age: 30_000 },
    ]);
    expect(sent("engagement")[0]?.url).toBe(`${location.origin}/start`);
    expect(sent("engagement")[0]).not.toHaveProperty("title");
  });

  it("reports only what is new after the visitor comes back, so reports add up", () => {
    const { engagement } = start();

    seconds(5);
    setVisible("hidden");
    seconds(600);
    setVisible("visible");
    seconds(7);
    layout(2200, 4000);
    scroll();
    setVisible("hidden");
    // A glance adds nothing worth a request.
    setVisible("visible");
    vi.advanceTimersByTime(300);
    setVisible("hidden");

    expect(engagement()).toEqual([
      { time: 5000, scroll: 25, first: true, age: 5000 },
      { time: 7000, scroll: 55, first: false, age: 612_000 },
    ]);
  });

  it("does not count time in another window or without any input", () => {
    const { engagement } = start();

    seconds(10);
    setFocus(false);
    seconds(100);
    setFocus(true);
    // Left open for an hour: 5 minutes count.
    seconds(3600);
    window.dispatchEvent(new Event("pagehide"));

    expect(engagement()[0]?.time).toBe(310_000);
  });

  it("reports a page when the next route replaces it", () => {
    const { sent, engagement } = start();

    seconds(4);
    layout(3000, 4000);
    scroll();
    history.pushState({}, "", "/next");
    // The router renders a shorter page before the pageview is recorded.
    layout(0, 2000);
    seconds(1);
    setVisible("hidden");

    expect(
      sent().map((p) => [p.type, new URL(String(p.url)).pathname]),
    ).toEqual([
      ["pageview", "/start"],
      ["engagement", "/start"],
      ["pageview", "/next"],
      ["engagement", "/next"],
    ]);
    expect(engagement()).toMatchObject([
      { time: 4000, scroll: 100, first: true },
      { time: 1000, scroll: 50, first: true, age: 1000 },
    ]);
  });

  it("measures a page left with the back button before the router replaces it", () => {
    const { engagement } = start();

    // Content arrived after the first measurement, and the visitor touched nothing.
    layout(0, 10_000);
    window.dispatchEvent(new Event("popstate"));
    replaceState({}, "", "/back");
    layout(0, 1000);
    seconds(1);

    expect(engagement()[0]).toMatchObject({ scroll: 10 });
  });

  it("counts a page shorter than the window as seen, and a page that grew by its new height", () => {
    layout(0, 700);
    const short = start();

    setVisible("hidden");
    expect(short.engagement()[0]?.scroll).toBe(100);

    setVisible("visible");
    layout(0, 1000);
    const grown = start();

    layout(0, 8000);
    setVisible("hidden");
    expect(grown.engagement()[0]?.scroll).toBe(13);

    // Never above 100% or below what was reported, however the page changes.
    setVisible("visible");
    layout(7500, 8000);
    scroll();
    layout(0, 20_000);
    scroll();
    seconds(2);
    setVisible("hidden");
    layout(0, 500);
    setVisible("visible");
    setVisible("hidden");
    expect(grown.engagement().map((e) => e.scroll)).toEqual([13, 30, 57]);
  });

  it("starts over when the page is restored from the back/forward cache", () => {
    const { sent, engagement } = start();

    seconds(3);
    window.dispatchEvent(new Event("pagehide"));
    seconds(500);
    restore();
    seconds(2);
    window.dispatchEvent(new Event("pagehide"));

    expect(sent().map((p) => p.type)).toEqual([
      "pageview",
      "engagement",
      "pageview",
      "engagement",
    ]);
    expect(engagement()).toEqual([
      { time: 3000, scroll: 25, first: true, age: 3000 },
      { time: 2000, scroll: 25, first: true, age: 2000 },
    ]);
  });

  it("counts a prerendered page from when it is shown, and one never shown not at all", () => {
    const prerendering = (value: boolean) =>
      Object.defineProperty(document, "prerendering", {
        value,
        configurable: true,
      });

    prerendering(true);
    setVisible("hidden");
    const { sent, engagement } = start();

    seconds(60);
    prerendering(false);
    Object.defineProperty(document, "visibilityState", {
      value: "visible",
      configurable: true,
    });
    document.dispatchEvent(new Event("prerenderingchange"));
    seconds(5);
    setVisible("hidden");

    expect(sent().map((p) => p.type)).toEqual(["pageview", "engagement"]);
    expect(engagement()).toEqual([
      { time: 5000, scroll: 25, first: true, age: 5000 },
    ]);

    // Opened in a background tab and closed there.
    const background = start();

    seconds(60);
    window.dispatchEvent(new Event("pagehide"));
    expect(background.sent().map((p) => p.type)).toEqual(["pageview"]);
  });

  it("is silent until the first page() call without automatic pageviews", () => {
    const { beacon, sent } = start({ autoPageviews: false });

    seconds(5);
    setVisible("hidden");
    setVisible("visible");
    expect(sent()).toEqual([]);

    beacon.page("/manual");
    seconds(2);
    setVisible("hidden");
    expect(sent("engagement")).toMatchObject([
      { url: `${location.origin}/manual`, engagement: { time: 2000 } },
    ]);
  });
});

describe("not found", () => {
  const answered = (responseStatus?: number) =>
    vi
      .spyOn(performance, "getEntriesByType")
      .mockReturnValue([
        { responseStatus } as unknown as PerformanceNavigationTiming,
      ]);

  it("reports a page the server answered with a 404 or 410", () => {
    for (const [status, count] of [
      [404, 1],
      [410, 1],
      [200, 0],
      [0, 0],
      [undefined, 0],
    ] as const) {
      answered(status);
      expect(start({ notFound: true }).sent("notFound")).toHaveLength(count);
    }

    answered(404);
    expect(start().sent("notFound")).toHaveLength(0);
  });

  it("reports explicit calls once per visit to the page", () => {
    answered(200);
    const { beacon, sent } = start();
    const go = (path: string) => {
      history.pushState({}, "", path);
      seconds(1);
    };

    go("/gone");
    // A component that renders twice, e.g. in React's strict mode.
    beacon.notFound();
    beacon.notFound();
    go("/");
    go("/gone");
    beacon.notFound();

    expect(sent("notFound")).toMatchObject([
      { name: "not_found", url: `${location.origin}/gone` },
      { url: `${location.origin}/gone` },
    ]);
  });

  it("does not count an automatic report again", () => {
    answered(404);
    const { beacon, sent } = start({ notFound: true });

    beacon.notFound();
    expect(sent("notFound")).toHaveLength(1);
  });
});

describe("forms", () => {
  const submit = (html: string) => {
    document.body.innerHTML = html;
    document
      .querySelector("form")
      ?.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
  };

  it("names the form by id, name or action path, and never reads its fields", () => {
    const { sent } = start({ forms: true });

    for (const html of [
      // Fields named "id" and "name" replace the form's own properties.
      `<form id="signup" name="x"><input name="id" value="secret"><input name="name" value="secret"></form>`,
      `<form name="newsletter"><input name="id" value="secret"></form>`,
      `<form action="/subscribe?email=secret#secret"></form>`,
      `<form action="mailto:secret@example.com"></form>`,
      `<form action="http://["></form>`,
      `<form></form>`,
    ]) {
      submit(html);
    }

    expect(sent("form").map((p) => p.props)).toEqual(
      ["signup", "newsletter", "/subscribe", "/start", "/start", "/start"].map(
        (form) => ({ form }),
      ),
    );
    expect(JSON.stringify(sent("form"))).not.toContain("secret");
  });

  it("counts a submit the app handles itself, and nothing when off", () => {
    const on = start({ forms: true });
    const off = start();

    document.body.innerHTML = `<form id="ajax"></form>`;

    const form = document.querySelector("form")!;

    form.addEventListener("submit", (event) => {
      event.preventDefault();
      event.stopImmediatePropagation();
    });
    form.dispatchEvent(
      new Event("submit", { bubbles: true, cancelable: true }),
    );

    expect(on.sent("form")).toMatchObject([{ props: { form: "ajax" } }]);
    expect(off.sent("form")).toEqual([]);
  });
});
