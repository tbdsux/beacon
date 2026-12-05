import { solidStart } from "@solidjs/start/config";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [solidStart()],
  // The workspace SDK has Solid 2 as a dev dependency: use this app's Solid 1 everywhere.
  resolve: { dedupe: ["solid-js", "@solidjs/router"] },
});
