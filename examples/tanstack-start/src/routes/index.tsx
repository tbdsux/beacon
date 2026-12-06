import { createFileRoute } from "@tanstack/react-router";
import { identify, track } from "@tbdhdev/beacon-sdk";

export const Route = createFileRoute("/")({ component: Home });

function Home() {
  return (
    <main>
      <h1>TanStack Start (SSR)</h1>
      <p>
        The first pageview is recorded after hydration, the rest after each
        client navigation.
      </p>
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
