export default defineNuxtConfig({
  compatibilityDate: "2026-12-01",
  devtools: { enabled: false },
  modules: ["@tbdhdev/beacon-sdk/nuxt"],
  beacon: {
    websiteId: "00000000-0000-4000-8000-00000000beac",
    endpoint: "http://localhost:8080/x/e",
    outbound: true,
    downloads: true,
    webVitals: true,
    notFound: true,
    forms: true,
    errors: true,
  },
});
