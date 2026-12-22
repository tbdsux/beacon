// Beacon browser core, shared by `@tbdhdev/beacon-sdk` and the zero-install script. Cookieless: never
// writes storage except the operator's own opt-out flag, set with `#beacon-ignore=true`.
export type BeaconProps = Record<string, string | number | boolean>;

export interface BeaconApi {
  /** Track a custom event, e.g. `track("signup_clicked", { plan: "pro" })`. */
  track: (name: string, props?: BeaconProps) => void;
  /** Opt-in identification for your own logged-in apps. Kept in memory only. */
  identify: (id: string, traits?: BeaconProps) => void;
  /** Record a pageview for `url` (default: the current location). Repeats of the last page are ignored. */
  page: (url?: string) => void;
  /**
   * Report that the current page does not exist, e.g. from a single-page app's "not found" route,
   * which the server answers with a 200. Repeats for the same page are ignored.
   */
  notFound: () => void;
}

export interface BeaconConfig {
  /** Website id from the Beacon dashboard. */
  websiteId: string;
  /**
   * Event endpoint: your ingest origin + prefix + event path (Settings → Tracking), e.g.
   * `https://beacon.example.com/x/e`. Relative URLs resolve against the page. Default `/x/e`.
   */
  endpoint?: string;
  /**
   * Record the first pageview and history navigations (pushState, replaceState to another path,
   * back/forward). Set `false` to call `page()` from your router instead. Default `true`.
   */
  autoPageviews?: boolean;
  /**
   * The app routes in the URL hash (`/#/pricing`, e.g. Vue's `createWebHashHistory` or React
   * Router's `HashRouter`): record the hash route as the page path. Default `false`.
   */
  hashRouting?: boolean;
  /** Track clicks on links to other hosts. */
  outbound?: boolean;
  /** Track clicks on file downloads (pdf, zip, csv, ...). */
  downloads?: boolean;
  /** Send LCP, CLS, INP and TTFB when the page is hidden. */
  webVitals?: boolean;
  /**
   * Record pages the server answered with a 404 or 410. Safari does not tell scripts the status;
   * call `notFound()` there, and in single-page apps.
   */
  notFound?: boolean;
  /** Track form submits: the form's id, name or action path, never what was typed into it. */
  forms?: boolean;
  /** Send uncaught JavaScript errors and unhandled promise rejections. */
  errors?: boolean;
}

/** What happened on a page since its last report, so reports can be added up. */
interface Engagement {
  /** Milliseconds the page was visible and in use. */
  time: number;
  /** Percentage points of the page's height newly scrolled into view. */
  scroll: number;
  /** The pageview's first report. */
  first: boolean;
  /** Milliseconds since the pageview, which tells ingest the visit this belongs to. */
  age: number;
}

interface ErrorReport {
  message: string;
  source: string;
  line: number;
  column: number;
  stack: string;
}

interface LayoutShift extends PerformanceEntry {
  value: number;
  hadRecentInput: boolean;
  /** Largest first. */
  sources?: { node: Node | null }[];
}

interface EventTiming extends PerformanceEntry {
  interactionId?: number;
  target: Node | null;
}

interface LargestPaint extends PerformanceEntry {
  element: Element | null;
  url: string;
}

/** What was behind a web vital: the element, plus the image (LCP) or the kind of input (INP). */
interface VitalCause {
  target?: string;
  url?: string;
  type?: "pointer" | "keyboard";
}

const IGNORE_KEY = "beacon.ignore";
const DOWNLOAD_RE =
  /\.(pdf|zip|gz|tgz|rar|7z|dmg|pkg|exe|msi|deb|rpm|apk|csv|xlsx?|docx?|pptx?|txt|mp3|mp4|mov|avi|wav|iso|epub)$/i;
// Campaign and click-id params that sites strip after landing; removing them is not a new page.
const CAMPAIGN_PARAM_RE = /^(utm_\w+|gclid|fbclid|msclkid)$/i;
// The query and fragment of a URL inside an error message or stack, up to its `:line:column`. Keep
// in sync with urlTailRe in the ingest service.
const URL_TAIL_RE =
  /(\/[^\s?#"<>]*)[?#][^\s"<>]*?((?::\d{1,7}){0,2}[)']?(?:[\s"<>]|$))/g;
// A page left open without any input counts as in use for this long.
const IDLE_MS = 300_000;
const MAX_ERRORS = 10;

// Identifies a page for deduplication: path and query, minus campaign params.
function pageKey(url: URL) {
  const params = new URLSearchParams(url.search);

  for (const name of [...params.keys()]) {
    if (CAMPAIGN_PARAM_RE.test(name)) {
      params.delete(name);
    }
  }

  return `${url.pathname}?${params}`;
}

/** Starts tracking in the browser. Call once per page load: it patches history and adds listeners. */
export function createBeacon(config: BeaconConfig): BeaconApi {
  const d = document;
  const loc = location;
  const website = config.websiteId;
  const endpoint = new URL(config.endpoint ?? "/x/e", loc.href).href;
  let ignored = false;

  try {
    const flag = /beacon-ignore=(true|false)/.exec(loc.hash)?.[1];

    if (flag === "true") {
      localStorage.setItem(IGNORE_KEY, "1");
    } else if (flag === "false") {
      localStorage.removeItem(IGNORE_KEY);
    }

    ignored = localStorage.getItem(IGNORE_KEY) === "1";
  } catch {
    // Storage blocked: tracking stays enabled.
  }

  // Opted out: no history patches, listeners or observers either.
  if (ignored) {
    const noop = () => undefined;

    return { track: noop, identify: noop, page: noop, notFound: noop };
  }

  let distinctId: string | undefined;
  // The last pageview: its dedupe key, path (for replaceState) and URL (for back/forward restores).
  let lastPage: string | undefined;
  let lastPath: string | undefined;
  let lastUrl: string | undefined;
  // The first pageview's URL, which web vitals (a page-load measurement) are filed under.
  let landingUrl: string | undefined;
  let referrer = d.referrer;
  let lastTitle = "";
  // Counts pageviews, so one still waiting for its title can tell a newer page has started.
  let views = 0;
  // Dedupe key of the page last reported as not found.
  let missing: string | undefined;

  // With hash routing, `/app#/pricing?plan=pro` and `/app/index.html#/pricing?plan=pro` are the
  // page `/app/pricing?plan=pro`, and `/app`, `/app#/` and `/app/#section` are its root `/app/`.
  const currentUrl = () => {
    if (!config.hashRouting) {
      return loc.href;
    }

    // Leading slashes (and backslashes, which URLs read as slashes) are not part of the route.
    const route = /^#!?\//.test(loc.hash)
      ? loc.hash.replace(/^#!?[/\\]+/, "")
      : "";
    const base = loc.pathname
      .replace(/\/index\.html?$/, "/")
      .replace(/\/?$/, "/");
    // An absolute URL, so neither `#/\evil.com` nor a `//evil.com/` path can change the host.
    const url = new URL(loc.origin + base + route);
    const own = new URLSearchParams(url.search);

    // The real query (where UTM tags usually are) still applies; the route's own params win.
    for (const [name, value] of new URLSearchParams(loc.search)) {
      if (!own.has(name)) {
        url.searchParams.append(name, value);
      }
    }

    return url.href;
  };

  const send = (type: string, extra: Record<string, unknown> = {}) => {
    const body = JSON.stringify({
      website,
      type,
      url: currentUrl(),
      title: d.title,
      screen: `${screen.width}x${screen.height}`,
      language: navigator.language,
      id: distinctId,
      ...extra,
    });
    // A cors-mode fetch always sends the page's real Origin, which ingest checks; sendBeacon sends
    // "Origin: null" under no-referrer/same-origin referrer policies, so it is only a fallback.
    const transmit = () => {
      if (typeof fetch === "function") {
        fetch(endpoint, {
          method: "POST",
          body,
          keepalive: true,
          credentials: "omit",
        }).catch(() => undefined);
      } else {
        navigator.sendBeacon?.(endpoint, body);
      }
    };

    // A prerendered page may never be shown: hold its events until the visitor opens it.
    if ((d as Document & { prerendering?: boolean }).prerendering) {
      d.addEventListener("prerenderingchange", transmit, { once: true });
    } else {
      transmit();
    }
  };

  const engage = observeEngagement((url, engagement) =>
    send("engagement", { url, title: undefined, engagement }),
  );

  const page = (path?: string) => {
    const url = new URL(path ?? currentUrl(), loc.href);
    const key = pageKey(url);

    if (key === lastPage) {
      return;
    }

    const view = ++views;

    lastPage = key;
    lastPath = url.pathname;
    lastUrl = url.href;
    landingUrl ??= url.href;

    if (key !== missing) {
      missing = undefined;
    }

    // Reports the page this one replaces.
    engage(url.href);

    const extra = { url: url.href, referrer };
    const route = () => new URL(currentUrl()).pathname;
    const at = route();
    const sendPageview = () => {
      // Waited for a title, but a newer page came first (another page() call, or the location
      // moved on before its own page() call): the title now is that page's.
      if (view !== views || route() !== at) {
        send("pageview", { ...extra, title: "" });

        return;
      }

      lastTitle = d.title;
      send("pageview", extra);
    };

    referrer = "";

    // Next.js empties <title> on client navigation and streams the new one in a moment later.
    if (d.title || !lastTitle) {
      sendPageview();
    } else {
      onTitle(sendPageview);
    }
  };

  const api: BeaconApi = {
    track: (name, props) => send("event", { name, props }),
    identify: (id, traits) => {
      distinctId = id;
      send("identify", { name: "identify", props: traits });
    },
    page,
    notFound: () => {
      const key = pageKey(new URL(currentUrl()));

      if (key !== missing) {
        missing = key;
        send("notFound", { name: "not_found" });
      }
    },
  };

  if (config.autoPageviews ?? true) {
    page();

    // Deferred so the app can render the new page (and its <title>) first.
    const later = () => setTimeout(() => page(), 0);
    // replaceState on the same path (stripping UTM tags, syncing filters) updates the URL, not the page.
    const replaced = (href: string) => {
      const url = new URL(href);

      if (url.pathname !== lastPath) {
        page(href);

        return;
      }

      lastPage = pageKey(url);
      lastUrl = href;
    };

    // Counts history calls, so a replaceState can tell another one came after it.
    let calls = 0;

    for (const method of ["pushState", "replaceState"] as const) {
      const original = history[method].bind(history);

      history[method] = (...args: Parameters<History["pushState"]>) => {
        original(...args);
        // Judge a replaceState by the URL it set: Vue Router's push() replaces the current entry
        // and then pushes the new one in the same tick, so location has moved on by the timeout.
        const href = currentUrl();
        const call = ++calls;

        setTimeout(() => {
          if (method === "pushState") {
            page();
          } else if (call === calls) {
            // A replaceState followed by another history call (a redirect chain) was never shown.
            replaced(href);
          }
        }, 0);
      };
    }

    addEventListener("popstate", later);

    if (config.hashRouting) {
      addEventListener("hashchange", later);
    }
  }

  // Back/forward cache restores show the page again without reloading it, and no router runs.
  addEventListener("pageshow", (event) => {
    if (event.persisted && lastUrl) {
      const url = lastUrl;

      // A new page load, which its web vitals are filed under.
      lastPage = landingUrl = undefined;
      page(url);
    }
  });

  // Left clicks, and middle clicks (auxclick) that open a link in a new tab.
  const onClick = (event: MouseEvent) => {
    if (event.type === "auxclick" && event.button !== 1) {
      return;
    }

    // composedPath() reaches into open shadow roots, where event.target stops at the host.
    const elements = event
      .composedPath()
      .filter((node): node is Element => node instanceof Element);
    const tagged =
      event.type === "click"
        ? elements.find((el) => el.getAttribute("data-beacon-event"))
        : undefined;

    if (tagged) {
      // fromEntries keeps a prop named `__proto__` as a prop.
      const props: BeaconProps = Object.fromEntries(
        Array.from(tagged.attributes)
          .filter(({ name }) => name.startsWith("data-beacon-prop-"))
          .map(({ name, value }) => [name.slice(17), value]),
      );

      api.track(tagged.getAttribute("data-beacon-event") ?? "", props);
    }

    const link = elements.find(
      (el): el is HTMLAnchorElement => el instanceof HTMLAnchorElement,
    );

    if (!link?.href || !/^https?:$/.test(link.protocol)) {
      return;
    }

    // Browsers ignore `download` on cross-origin links and navigate instead.
    const isDownload =
      DOWNLOAD_RE.test(link.pathname) ||
      (link.hasAttribute("download") && link.host === loc.host);

    if (config.downloads && isDownload) {
      send("download", { name: "download", props: { url: link.href } });
    } else if (config.outbound && link.host !== loc.host) {
      send("outbound", { name: "outbound", props: { url: link.href } });
    }
  };

  d.addEventListener("click", onClick, true);
  d.addEventListener("auxclick", onClick, true);

  if (config.notFound) {
    const navigation = performance.getEntriesByType("navigation")[0] as
      | (PerformanceNavigationTiming & { responseStatus?: number })
      | undefined;

    if (/^4(04|10)$/.test(`${navigation?.responseStatus}`)) {
      api.notFound();
    }
  }

  if (config.forms) {
    // Capturing, so a submit the app handles itself with preventDefault() still counts.
    d.addEventListener(
      "submit",
      (event) =>
        send("form", {
          name: "form_submit",
          props: {
            form: formLabel(
              event.target as HTMLFormElement,
              new URL(currentUrl()).pathname,
            ),
          },
        }),
      true,
    );
  }

  if (config.errors) {
    observeErrors((error, load) =>
      send("error", { title: undefined, error, load }),
    );
  }

  if (config.webVitals) {
    // Vitals describe the page load, so they belong to the first page recorded (after any redirect
    // the router made before its first page() call), not the route open when the tab is hidden.
    observeVitals((vitals, load, causes) =>
      send("vitals", {
        url: landingUrl ?? currentUrl(),
        props: vitals,
        load,
        causes,
      }),
    );
  }

  return api;
}

// Calls back once document.title is set, or after 1s.
function onTitle(callback: () => void) {
  const done = () => {
    observer.disconnect();
    clearTimeout(timer);
    callback();
  };

  const observer = new MutationObserver(() => {
    if (document.title) {
      done();
    }
  });
  const timer = setTimeout(done, 1000);

  observer.observe(document.documentElement, {
    childList: true,
    subtree: true,
    characterData: true,
  });
}

// Ids and classes with a digit are often generated (`:r1:`, `css-1x2y3z`) or a record's id, which would
// report one element under many names.
const STABLE_NAME_RE = /^[a-z_-]{1,30}$/i;

// Names an element: the nearest `data-beacon-label`, else a short selector. Never its text or value.
function describeElement(node?: EventTarget | null): string | undefined {
  let el = node instanceof Element ? node : (node as Node)?.parentElement;
  let path = el
    ?.closest("[data-beacon-label]")
    ?.getAttribute("data-beacon-label");

  if (path) {
    return path.slice(0, 200);
  }

  for (let depth = 0; el && depth < 3; depth++) {
    const { id, localName } = el;
    let name = localName;
    let next = el.parentElement;

    if (STABLE_NAME_RE.test(id)) {
      name += `#${id}`;
      next = null;
    } else {
      const twins = Array.from(next?.children ?? [el]).filter(
        (child) => child.localName === localName,
      );

      name += Array.from(el.classList)
        .filter((c) => STABLE_NAME_RE.test(c))
        .slice(0, 2)
        .map((c) => `.${c}`)
        .join("");

      if (twins[1]) {
        name += `:nth-of-type(${twins.indexOf(el) + 1})`;
      }
    }

    path = path ? `${name} > ${path}` : name;
    el = next;
  }

  // Cut from the front, so the element itself is kept.
  return path?.slice(-200);
}

// Reports how long each page was in use and how far it was scrolled, when it is hidden or replaced.
// Returns a function to call with the URL of every new pageview.
function observeEngagement(
  report: (url: string, engagement: Engagement) => void,
) {
  const d = document;
  let url: string | undefined;
  // Wall clock, which keeps running while the device sleeps.
  let opened = 0;
  let last = 0;
  let time = 0;
  // The lowest pixel shown so far and the page's current height, 0 until the visitor sees the page.
  let bottom = 0;
  let height = 0;
  // The scroll depth already reported, in percent.
  let depth = 0;
  let first = true;
  let visible = false;
  let active = false;

  const count = () => {
    const now = performance.now();

    if (active) {
      time += Math.min(now - last, IDLE_MS);
    }

    last = now;
  };

  const flush = () => {
    // Against the height now, so a page that grew (lazy images, endless lists) is not at 100%. A page
    // shorter than the window is seen whole, and one replaced before it was measured has time only.
    const seen = Math.min(Math.round((bottom / (height || 1)) * 100), 100);

    if (url && (time >= 1000 || (height && (first || seen > depth)))) {
      report(url, {
        time: Math.round(time),
        scroll: Math.max(seen - depth, 0),
        first,
        age: Date.now() - opened,
      });
      time = 0;
      first = false;
      depth = Math.max(depth, seen);
    }
  };

  const update = (event?: Event) => {
    const wasVisible = visible;

    count();
    visible = event?.type !== "pagehide" && d.visibilityState === "visible";
    active = visible && d.hasFocus();

    if (event?.type === "prerenderingchange") {
      opened = Date.now();
    }

    if (visible || wasVisible) {
      const root = d.scrollingElement ?? d.documentElement;

      bottom = Math.max(bottom, root.scrollTop + root.clientHeight);
      height = root.scrollHeight;
    }

    // The visitor may never come back, so every hide reports what is new since the last one.
    if (wasVisible && !visible) {
      flush();
    }
  };

  // Capturing: popstate must be measured before the router renders the next page, and
  // prerenderingchange does not bubble up to window.
  for (const type of [
    "visibilitychange",
    "pagehide",
    "pageshow",
    "prerenderingchange",
    "focus",
    "blur",
    "scroll",
    "pointerdown",
    "keydown",
    "popstate",
  ]) {
    addEventListener(type, update, true);
  }

  return (next: string) => {
    const replacing = url;

    // Not measured here: the next page may already be on screen.
    count();
    flush();
    url = next;
    opened = Date.now();
    time = bottom = height = depth = 0;
    first = true;

    // Until a slow router renders, the old page is still on screen where the visitor scrolled it, so
    // only the first page is measured now and later ones on their first event.
    if (!replacing) {
      update();
    }
  };
}

// Names a form by its id, name or action path. Attributes, because a field called "id" or "name"
// replaces the form's own property.
function formLabel(form: HTMLFormElement, pagePath: string) {
  const label = form.getAttribute("id") || form.getAttribute("name");

  if (label) {
    return label;
  }

  try {
    const action = new URL(form.getAttribute("action") ?? "", document.baseURI);

    // Not a `mailto:` address or a `javascript:` action.
    if (/^https?:$/.test(action.protocol)) {
      return action.pathname;
    }
  } catch {
    // An unparsable action.
  }

  return pagePath;
}

// Reports each distinct uncaught error once per page load, without query strings or fragments.
function observeErrors(report: (error: ErrorReport, load: string) => void) {
  const newLoad = () => crypto.getRandomValues(new Uint32Array(2)).join("-");
  const clean = (text = "") => text.slice(0, 2000).replace(URL_TAIL_RE, "$1$2");
  const seen = new Set<string>();
  let load = newLoad();

  const onError = (event: ErrorEvent | PromiseRejectionEvent) => {
    try {
      const rejected = "reason" in event;
      const error = (rejected ? event.reason : event.error) as
        | { message?: unknown; stack?: string }
        | null
        | undefined;
      const source = clean(rejected ? "" : event.filename);
      const line = rejected ? 0 : event.lineno;
      const column = rejected ? 0 : event.colno;
      const stack = clean(error?.stack);
      // An Error prints as "TypeError: …"; a plain object with a message would not.
      const thrown: unknown = stack ? error : (error?.message ?? error);
      const message = clean(rejected ? String(thrown) : event.message);
      const key = [message, source, line, column].join();

      // Browser extensions run in the page too, but their errors are not the site's.
      if (
        seen.size < MAX_ERRORS &&
        !seen.has(key) &&
        !/-extension:\/\//.test(source || stack)
      ) {
        seen.add(key);
        report({ message, source, line, column, stack }, load);
      }
    } catch {
      // A thrown value that cannot be read or printed.
    }
  };

  addEventListener("error", onError);
  addEventListener("unhandledrejection", onError);
  // A back/forward cache restore is a new page load.
  addEventListener("pageshow", (event) => {
    if (event.persisted) {
      load = newLoad();
      seen.clear();
    }
  });
}

function observeVitals(
  report: (
    vitals: Record<string, number>,
    load: string,
    causes: Record<string, VitalCause>,
  ) => void,
) {
  // Every report from one page load carries the same id, so the dashboard counts it once.
  const newLoad = () =>
    Array.from(crypto.getRandomValues(new Uint8Array(8)), (byte) =>
      byte.toString(16).padStart(2, "0"),
    ).join("");
  let load = newLoad();
  let vitals: Record<string, number> = {};
  // Described as entries arrive: the element may be gone by the time the page is hidden.
  let causes: Record<string, VitalCause> = {};
  // What the last report sent, per metric.
  let sent: Record<string, number> = {};
  // Entries the browser has queued but not yet delivered, pulled in just before reporting.
  const flushes: (() => void)[] = [];
  const observe = (
    type: string,
    callback: (entries: PerformanceEntry[]) => void,
    extra: Record<string, unknown> = {},
  ) => {
    try {
      const observer = new PerformanceObserver((list) =>
        callback(list.getEntries()),
      );

      observer.observe({ type, buffered: true, ...extra });
      flushes.push(() => callback(observer.takeRecords()));
    } catch {
      // Entry type unsupported in this browser.
    }
  };

  const navigation = performance.getEntriesByType("navigation")[0] as
    | (PerformanceNavigationTiming & { activationStart?: number })
    | undefined;
  // A prerendered page loads before the visitor opens it: LCP and TTFB count from activation,
  // whose time the entry only has once the page is shown.
  const activation = () => navigation?.activationStart ?? 0;
  const prerendering = (document as Document & { prerendering?: boolean })
    .prerendering;

  // LCP only counts paints before the page was first hidden (as in the web-vitals library): a page
  // opened in a background tab, or one the visitor comes back to, would report the wait as LCP.
  // The browser's visibility history (Chromium) also covers a hide before Beacon started, e.g. before
  // hydration. A prerendered page is hidden until it is shown, which is not the visitor leaving.
  let firstHidden = prerendering
    ? Infinity
    : (performance
        .getEntriesByType("visibility-state")
        .find(
          (entry) => entry.name === "hidden" && entry.startTime >= activation(),
        )?.startTime ?? (document.visibilityState === "hidden" ? 0 : Infinity));

  // Kept raw: a paint while prerendering comes before activationStart is known, so the report
  // subtracts it instead.
  let lcpStart: number | undefined;

  observe("largest-contentful-paint", (entries) => {
    for (const entry of entries as LargestPaint[]) {
      if (entry.startTime < firstHidden) {
        lcpStart = entry.startTime;
        causes.LCP = {
          target: describeElement(entry.element),
          // Without the query, which may hold a signature. Skips data: and blob: images.
          url: /^https?:[^?#]+/.exec(entry.url)?.[0],
        };
      }
    }
  });

  // A page that never shifts has a CLS of 0, which must be reported too, but only where layout
  // shifts can be observed at all (not in Safari or Firefox).
  const shifts =
    globalThis.PerformanceObserver?.supportedEntryTypes?.includes(
      "layout-shift",
    );

  if (shifts) {
    vitals.CLS = 0;
  }

  // CLS: largest session window (shifts < 1s apart, window < 5s).
  let windowValue = 0;
  let windowStart = 0;
  let previous = 0;
  // The largest shift in the window, and the element that moved.
  let largestShift = 0;
  let shifted: string | undefined;

  observe("layout-shift", (entries) => {
    for (const entry of entries as LayoutShift[]) {
      if (entry.hadRecentInput) {
        continue;
      }

      const sameWindow =
        windowValue > 0 &&
        entry.startTime - previous < 1000 &&
        entry.startTime - windowStart < 5000;

      windowValue = sameWindow ? windowValue + entry.value : entry.value;
      windowStart = sameWindow ? windowStart : entry.startTime;
      previous = entry.startTime;

      if (!sameWindow || entry.value > largestShift) {
        largestShift = entry.value;
        shifted = describeElement(entry.sources?.find((s) => s.node)?.node);
      }

      if (windowValue > (vitals.CLS ?? 0)) {
        vitals.CLS = windowValue;
        causes.CLS = { target: shifted };
      }
    }
  });

  // A handler that removes its own element (closing a dialog) leaves the entry without a target, so
  // the element is also named when the input happens.
  let inputAt = Infinity;
  let inputTarget: string | undefined;

  for (const type of ["pointerdown", "keydown"]) {
    addEventListener(
      type,
      (event) => {
        inputAt = event.timeStamp;
        inputTarget = describeElement(event.target);
      },
      true,
    );
  }

  const onInteraction = (entry: EventTiming) => {
    if (entry.duration > (vitals.INP ?? -1)) {
      vitals.INP = entry.duration;
      causes.INP = {
        target:
          describeElement(entry.target) ??
          (inputAt <= entry.startTime ? inputTarget : undefined),
        type: /^key/.test(entry.name) ? "keyboard" : "pointer",
      };
    }
  };

  // shortcut: INP is the slowest interaction, not the p98; matches web-vitals below ~50 interactions per page.
  // getWebVitals keeps each page load's largest value, so a p98 (which can drop) needs that query changed too.
  observe(
    "event",
    (entries) => {
      for (const entry of entries as EventTiming[]) {
        if (entry.interactionId) {
          onInteraction(entry);
        }
      }
    },
    { durationThreshold: 40 },
  );
  // "event" entries start at 40ms, so a page whose interactions are all fast would report no INP.
  // The first input is always reported, whatever its duration (as the web-vitals library does).
  observe("first-input", (entries) =>
    (entries as EventTiming[]).forEach(onInteraction),
  );

  // 0 (or a time still to come) when the browser has no real value, e.g. for some cached loads.
  const ttfb = () => {
    if (
      navigation &&
      navigation.responseStart > 0 &&
      navigation.responseStart <= performance.now()
    ) {
      vitals.TTFB = Math.max(navigation.responseStart - activation(), 0);
    }
  };

  if (prerendering) {
    document.addEventListener("prerenderingchange", ttfb, { once: true });
  } else {
    ttfb();
  }

  // A back/forward cache restore is a new page load without a network load or first paint: it
  // gets its own id, and CLS and INP start over.
  addEventListener("pageshow", (event) => {
    if (event.persisted) {
      load = newLoad();
      vitals = shifts ? { CLS: 0 } : {};
      causes = {};
      sent = {};
      windowValue = 0;
      lcpStart = undefined;
    }
  });

  // CLS and INP keep growing while the page stays open, so each hide reports what changed since the
  // last report. The visitor may never come back, so waiting for a final value would lose it.
  // visibilitychange bubbles up from document; pagehide covers browsers that skip it on unload.
  const onHide = (event: Event) => {
    if (event.type !== "pagehide" && document.visibilityState !== "hidden") {
      return;
    }

    firstHidden = Math.min(firstHidden, performance.now());

    for (const flush of flushes) {
      flush();
    }

    if (lcpStart !== undefined) {
      vitals.LCP = Math.max(lcpStart - activation(), 0);
    }

    const changed = Object.fromEntries(
      Object.entries(vitals).filter(([name, value]) => sent[name] !== value),
    );

    if (Object.keys(changed).length > 0) {
      Object.assign(sent, changed);
      report(changed, load, causes);
    }
  };

  addEventListener("visibilitychange", onHide);
  addEventListener("pagehide", onHide);
}
