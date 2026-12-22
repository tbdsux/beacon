import { Title } from "@solidjs/meta";
import { createRouter } from "@solidjs/router";
import { render } from "@solidjs/web";
import { identify, track } from "@tbdhdev/beacon-sdk";
import { Beacon } from "@tbdhdev/beacon-sdk/solid";
import { Loading } from "solid-js";

function Home() {
  return (
    <main>
      <Title>Beacon × Solid</Title>
      <h1>Solid 2 (Solid Router)</h1>
      <p>Pageviews come from Solid Router location changes.</p>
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
        ·{" "}
        <a href="/report.csv" download>
          Download CSV
        </a>
      </p>
    </main>
  );
}

function Pricing() {
  return (
    <main>
      <Title>Pricing · Beacon × Solid</Title>
      <h1>Pricing</h1>
      <p>Free while you test.</p>
    </main>
  );
}

const Router = createRouter({
  routes: [
    { path: "/", component: Home },
    { path: "/pricing", component: Pricing },
  ],
});

render(
  () => (
    <Router>
      {(props) => (
        // Inside the boundary, the first pageview waits for the first route (Solid 2).
        <Loading fallback={<p>Loading…</p>}>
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
          {props.children}
        </Loading>
      )}
    </Router>
  ),
  document.querySelector("#app")!,
);
