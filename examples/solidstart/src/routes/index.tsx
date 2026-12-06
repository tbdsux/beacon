import { Title } from "@solidjs/meta";
import { identify, track } from "@tbdhdev/beacon-sdk";

export default function Home() {
  return (
    <main>
      <Title>Beacon × SolidStart</Title>
      <h1>SolidStart 2 (Solid 1, SSR)</h1>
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
        <a href="/report.csv" download="">
          Download CSV
        </a>
      </p>
    </main>
  );
}
