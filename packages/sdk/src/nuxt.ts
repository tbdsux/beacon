import { addImports, addPluginTemplate, defineNuxtModule } from "nuxt/kit";
import type { NuxtModule } from "nuxt/schema";
import type { BeaconConfig } from "./index.js";

export type BeaconNuxtOptions = Omit<BeaconConfig, "autoPageviews">;

/**
 * Nuxt module: add `"@tbdhdev/beacon-sdk/nuxt"` to `modules` and set options under `beacon`. Starts
 * Beacon in the browser, records a pageview once each page has rendered and auto-imports
 * `useBeacon()`.
 */
const beaconModule: NuxtModule<BeaconNuxtOptions> =
  defineNuxtModule<BeaconNuxtOptions>({
    meta: { name: "@tbdhdev/beacon-sdk", configKey: "beacon" },
    setup(options, nuxt) {
      const { public: runtime } = nuxt.options.runtimeConfig;

      // Public runtime config, so NUXT_PUBLIC_BEACON_WEBSITE_ID (and the other options) can be set
      // when the app starts instead of when it is built. Values already set there win.
      runtime.beacon = {
        ...options,
        ...(runtime.beacon as Partial<BeaconNuxtOptions> | undefined),
      };
      // A generated client plugin: the package ships no runtime file that needs Nuxt's aliases.
      // page:loading:end runs once per navigation (query-only ones included) and on first load.
      // Nuxt writes the new <title> in a microtask after it, hence setTimeout; router.afterEach
      // would be even earlier. A first load that shows error.vue renders no page and has no
      // page:loading:end, hence app:suspense:resolve too, which runs once the first page (or
      // error.vue) has resolved and Nuxt has written its head (page() skips the repeat).
      addPluginTemplate({
        filename: "beacon.client.mjs",
        mode: "client",
        getContents:
          () => `import { defineNuxtPlugin, useRuntimeConfig } from "#app";
import { init, page } from "@tbdhdev/beacon-sdk";

export default defineNuxtPlugin((nuxtApp) => {
  const record = () => setTimeout(() => page(), 0);

  init({ ...useRuntimeConfig().public.beacon, autoPageviews: false });
  nuxtApp.hook("app:suspense:resolve", record);
  nuxtApp.hook("page:loading:end", record);
});
`,
      });
      addImports({ name: "useBeacon", from: "@tbdhdev/beacon-sdk/vue" });
    },
  });

export default beaconModule;
