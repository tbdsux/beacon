import { createRouter } from "@tanstack/react-router";
import { initBeacon } from "@tbdhdev/beacon-sdk/tanstack-router";
import { routeTree } from "./routeTree.gen";

// Runs on the server for every request and once in the browser; Beacon only starts in the browser.
export function getRouter() {
  const router = createRouter({ routeTree, scrollRestoration: true });

  initBeacon(router, {
    websiteId: "00000000-0000-4000-8000-00000000beac",
    endpoint: "/api/e",
    outbound: true,
    downloads: true,
    webVitals: true,
    notFound: true,
    forms: true,
    errors: true,
  });

  return router;
}

declare module "@tanstack/react-router" {
  interface Register {
    router: ReturnType<typeof getRouter>;
  }
}
