import { identify, init, track } from "@tbdhdev/beacon-sdk";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter, Link, Route, Routes } from "react-router";

// A client-only SPA can start Beacon at module scope. Automatic pageviews follow React Router's
// history.pushState calls.
init({
  websiteId: "00000000-0000-4000-8000-00000000beac",
  endpoint: "http://localhost:8080/x/e",
  outbound: true,
  downloads: true,
  webVitals: true,
  notFound: true,
  forms: true,
  errors: true,
});

function Home() {
  return (
    <main>
      <h1>React + Vite (React Router)</h1>
      <p>Client-side navigation between pages should record pageviews.</p>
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
  );
}

function Pricing() {
  return (
    <main>
      <h1>Pricing</h1>
      <p>Free while you test.</p>
    </main>
  );
}

createRoot(document.querySelector("#root")!).render(
  <StrictMode>
    <BrowserRouter>
      <nav>
        <Link to="/">Home</Link> · <Link to="/pricing">Pricing</Link> ·{" "}
        <Link to="/pricing?plan=pro">Pricing (pro)</Link>
      </nav>
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/pricing" element={<Pricing />} />
      </Routes>
    </BrowserRouter>
  </StrictMode>,
);
