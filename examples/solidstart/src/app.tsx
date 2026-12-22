import { MetaProvider } from "@solidjs/meta";
import { Router } from "@solidjs/router";
import { FileRoutes } from "@solidjs/start/router";
import { Beacon } from "@tbdhdev/beacon-sdk/solid";
import { Suspense } from "solid-js";

export default function App() {
  return (
    <Router
      root={(props) => (
        <MetaProvider>
          <Beacon
            websiteId="00000000-0000-4000-8000-00000000beac"
            endpoint="http://localhost:8080/x/e"
            outbound
            downloads
            webVitals
            notFound
            forms
            errors
          />
          <nav>
            <a href="/">Home</a> · <a href="/pricing">Pricing</a> ·{" "}
            <a href="/pricing?plan=pro">Pricing (pro)</a>
          </nav>
          <Suspense>{props.children}</Suspense>
        </MetaProvider>
      )}
    >
      <FileRoutes />
    </Router>
  );
}
