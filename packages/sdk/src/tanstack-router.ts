import { type BeaconConfig, init, page } from "./index.js";

/** The part of a TanStack Router instance (React, Solid or Vue) that Beacon uses. */
interface TanStackRouter {
  subscribe(event: "onRendered", listener: () => void): unknown;
}

/**
 * Starts Beacon in the browser and records a pageview each time the router renders a new
 * location, including hydration in TanStack Start. Call it where you create the router; on the
 * server it does nothing.
 */
export function initBeacon(
  router: TanStackRouter,
  config: Omit<BeaconConfig, "autoPageviews">,
): void {
  if (typeof window === "undefined") {
    return;
  }

  init({ ...config, autoPageviews: false });
  // onRendered runs after the new route (and its <title>) is on screen.
  router.subscribe("onRendered", () => page());
}
