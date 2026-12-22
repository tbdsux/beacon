import beacon from "@tbdhdev/beacon-sdk/astro";
import { defineConfig } from "astro/config";

export default defineConfig({
  integrations: [
    beacon({
      websiteId: "00000000-0000-4000-8000-00000000beac",
      endpoint: "http://localhost:8080/x/e",
      outbound: true,
      downloads: true,
      webVitals: true,
      notFound: true,
      forms: true,
      errors: true,
    }),
  ],
});
