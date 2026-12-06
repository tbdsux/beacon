import { defineConfig } from "tsdown";

export default defineConfig({
  // One entry per subpath in package.json "exports".
  entry: [
    "src/index.ts",
    "src/react.ts",
    "src/vue.ts",
    "src/nuxt.ts",
    "src/sveltekit.ts",
    "src/solid.ts",
    "src/astro.ts",
    "src/tanstack-router.ts",
    "src/server.ts",
  ],
  // Neutral keeps .js/.d.ts names (type: module), which "exports" points at.
  platform: "neutral",
  target: "es2020",
  dts: true,
  sourcemap: true,
  // SvelteKit's virtual module, provided by the app at build time.
  deps: { neverBundle: ["$app/navigation"] },
  // react.ts's "use client" is kept: it is an entry, so it stays at the top of dist/react.js.
  checks: { moduleLevelDirective: false },
});
