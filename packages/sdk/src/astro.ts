import type { AstroIntegration } from "astro";
import { type BeaconConfig, init, page } from "./index.js";

export type BeaconAstroOptions = Omit<BeaconConfig, "autoPageviews">;

/** Astro integration: `integrations: [beacon({ websiteId, endpoint })]` in `astro.config.mjs`. */
export default function beacon(config: BeaconAstroOptions): AstroIntegration {
  return {
    name: "@tbdhdev/beacon-sdk",
    hooks: {
      "astro:config:setup": ({ injectScript }) => {
        injectScript(
          "page",
          `import { start } from "@tbdhdev/beacon-sdk/astro"; start(${JSON.stringify(config)});`,
        );
      },
    },
  };
}

/**
 * Browser side of the integration, imported by the script it injects into every page. Records
 * the page load and every `<ClientRouter />` (View Transitions) navigation.
 */
export function start(config: BeaconAstroOptions): void {
  init({ ...config, autoPageviews: false });
  page();
  document.addEventListener("astro:page-load", () => page());
}
