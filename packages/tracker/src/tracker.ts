// Beacon zero-install tracker: the `@tbdhdev/beacon-sdk` core, configured from its own `<script data-*>`
// attributes and exposed as `window.beacon`.
import {
  type BeaconApi,
  identify,
  init,
  notFound,
  page,
  track,
} from "@tbdhdev/beacon-sdk";

type QueuedCall = [keyof BeaconApi, ...unknown[]];

// Replaced by the ingest service with the live event path when serving the script.
const EVENT_PATH = "__BEACON_EVENT_PATH__";

const w = window as unknown as Window & {
  beacon?: BeaconApi & { q?: QueuedCall[] };
};
// currentScript is null in a <script type="module">: find the module tag by its attribute instead.
// Only a module tag, so another vendor's classic <script data-website-id> is never picked.
const script = (document.currentScript ??
  document.querySelector(
    'script[type="module"][data-website-id][src]',
  )) as HTMLScriptElement | null;
const attr = (name: string) => script?.getAttribute(`data-${name}`);
const website = attr("website-id");

if (script && website) {
  const api: BeaconApi = { track, identify, page, notFound };

  // Calls queued before the script loaded wait in the SDK until init() sends the first pageview.
  for (const [method, ...args] of w.beacon?.q ?? []) {
    // A queued typo must not stop the tracker from starting. Not Object.hasOwn: the bundle targets
    // ES2020 browsers.
    if (Object.prototype.hasOwnProperty.call(api, method)) {
      (api[method] as (...a: unknown[]) => void)(...args);
    }
  }

  w.beacon = api;
  init({
    websiteId: website,
    endpoint: new URL(EVENT_PATH, script.src).href,
    outbound: attr("outbound") === "true",
    downloads: attr("downloads") === "true",
    webVitals: attr("web-vitals") === "true",
    notFound: attr("not-found") === "true",
    forms: attr("forms") === "true",
    errors: attr("errors") === "true",
    hashRouting: attr("hash-routing") === "true",
  });
}
