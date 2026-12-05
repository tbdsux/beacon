/// <reference types="@sveltejs/kit" />

import { afterNavigate } from "$app/navigation";
import { type BeaconConfig, init, page } from "./index.js";

/**
 * Starts Beacon in the browser and records a pageview after the first render and every
 * navigation. Call it from the root `+layout.svelte` script: like `afterNavigate`, it must run
 * during component initialization. Does nothing during SSR.
 */
export function initBeacon(config: Omit<BeaconConfig, "autoPageviews">): void {
  afterNavigate(() => {
    init({ ...config, autoPageviews: false });
    page();
  });
}
