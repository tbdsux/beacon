import { defineConfig } from "vitest/config";

const appNavigation = "$app/navigation";

export default defineConfig({
  // Browser builds: solid-js resolves to its server build (no effects) otherwise.
  resolve: { conditions: ["browser"] },
  plugins: [
    {
      // SvelteKit's virtual module, so src/sveltekit.ts can load; tests mock it.
      name: "sveltekit-stub",
      resolveId: (id) => (id === appNavigation ? id : undefined),
      load: (id) =>
        id === appNavigation
          ? "export const afterNavigate = () => {};"
          : undefined,
    },
  ],
  test: {
    // Node would load these packages itself, with its own conditions, and get Solid's server build:
    // a second Solid next to the browser build the tests use.
    server: { deps: { inline: [/solid-js/, /@solidjs\//] } },
    environment: "happy-dom",
    environmentOptions: {
      happyDOM: { url: "https://example.com/start?utm_source=news" },
    },
  },
});
