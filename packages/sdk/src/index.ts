import {
  type BeaconApi,
  type BeaconConfig,
  type BeaconProps,
  createBeacon,
} from "./core.js";

export type { BeaconApi, BeaconConfig, BeaconProps };

let beacon: BeaconApi | undefined;
// Calls made before init() (e.g. a child component's effect) run right after it. Capped, for an
// app that never calls init() (e.g. no consent).
const queue: [keyof BeaconApi, unknown[]][] = [];
const isBrowser = () =>
  typeof window !== "undefined" && typeof document !== "undefined";

function call(method: keyof BeaconApi, args: unknown[]) {
  if (beacon) {
    try {
      (beacon[method] as (...a: unknown[]) => void)(...args);
    } catch {
      // Bad input from the app (an unparsable URL, props JSON can't encode): never break the page.
    }
  } else if (isBrowser() && queue.length < 100) {
    queue.push([method, args]);
  }
}

/** Starts Beacon. Safe to call during SSR (no-op) and more than once (later calls are ignored). */
export function init(config: BeaconConfig): void {
  // Without a website id every event would be refused, e.g. when its env var is missing.
  if (beacon || !isBrowser() || !config.websiteId) {
    return;
  }

  try {
    beacon = createBeacon(config);
  } catch {
    // A malformed endpoint: tracking stays off rather than breaking the page.
    return;
  }

  for (const [method, args] of queue.splice(0)) {
    call(method, args);
  }
}

export function track(name: string, props?: BeaconProps): void {
  call("track", [name, props]);
}

export function identify(id: string, traits?: BeaconProps): void {
  call("identify", [id, traits]);
}

export function page(url?: string): void {
  call("page", [url]);
}

export function notFound(): void {
  call("notFound", []);
}
