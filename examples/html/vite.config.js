import { defineConfig } from "vite";

// Multi-page: /pricing serves pricing.html, and there is no SPA fallback.
export default defineConfig({ appType: "mpa" });
