import {
  createRootRoute,
  createRoute,
  createRouter,
  HeadContent,
  Link,
  Outlet,
  RouterProvider,
} from "@tanstack/react-router";
import { identify, track } from "@tbdhdev/beacon-sdk";
import { initBeacon } from "@tbdhdev/beacon-sdk/tanstack-router";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";

const rootRoute = createRootRoute({
  head: () => ({ meta: [{ title: "Beacon × TanStack Router" }] }),
  component: () => (
    <>
      <HeadContent />
      <nav>
        <Link to="/">Home</Link> · <Link to="/pricing">Pricing</Link> ·{" "}
        <Link to="/pricing" search={{ plan: "pro" }}>
          Pricing (pro)
        </Link>
      </nav>
      <Outlet />
    </>
  ),
});

const homeRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/",
  component: () => (
    <main>
      <h1>TanStack Router (React)</h1>
      <p>Pageviews come from the router&apos;s onRendered event.</p>
      <h2>Event playground</h2>
      <button
        type="button"
        onClick={() => track("signup_clicked", { plan: "pro" })}
      >
        track()
      </button>{" "}
      <button
        type="button"
        data-beacon-event="cta_clicked"
        data-beacon-prop-location="hero"
      >
        data-beacon-event
      </button>{" "}
      <button
        type="button"
        onClick={() => identify("user_123", { plan: "pro" })}
      >
        identify()
      </button>
      <p>
        <a href="https://github.com" target="_blank" rel="noreferrer">
          Outbound link
        </a>{" "}
        · <a href="/report.csv">Download CSV</a>
      </p>
    </main>
  ),
});

const pricingRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/pricing",
  validateSearch: (search: Record<string, unknown>): { plan?: string } =>
    typeof search.plan === "string" ? { plan: search.plan } : {},
  head: () => ({ meta: [{ title: "Pricing · Beacon × TanStack Router" }] }),
  component: () => (
    <main>
      <h1>Pricing</h1>
      <p>Free while you test.</p>
    </main>
  ),
});

const router = createRouter({
  routeTree: rootRoute.addChildren([homeRoute, pricingRoute]),
});

initBeacon(router, {
  websiteId: "00000000-0000-4000-8000-00000000beac",
  endpoint: "http://localhost:8080/x/e",
  outbound: true,
  downloads: true,
  webVitals: true,
  notFound: true,
  forms: true,
  errors: true,
});

declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router;
  }
}

createRoot(document.querySelector("#root")!).render(
  <StrictMode>
    <RouterProvider router={router} />
  </StrictMode>,
);
