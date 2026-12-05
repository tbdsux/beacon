import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "happy-dom",
    environmentOptions: {
      happyDOM: {
        url: "https://example.com/start?utm_source=news",
        // Test pages hold <script src> tags that must not load (and not log errors either).
        settings: { handleDisabledFileLoadingAsSuccess: true },
      },
    },
  },
});
