<script lang="ts">
  import { identify, track } from "@tbdhdev/beacon-sdk";
</script>

<svelte:head><title>Beacon × SvelteKit</title></svelte:head>

<main>
  <h1>SvelteKit (SSR)</h1>
  <p>Pageviews come from afterNavigate.</p>
  <h2>Event playground</h2>
  <button type="button" onclick={() => track("signup_clicked", { plan: "pro" })}>
    track()
  </button>
  <button
    type="button"
    data-beacon-event="cta_clicked"
    data-beacon-prop-location="hero">data-beacon-event</button
  >
  <button type="button" onclick={() => identify("user_123", { plan: "pro" })}>
    identify()
  </button>
  <p>
    <a href="https://github.com" target="_blank" rel="noreferrer">Outbound link</a>
    · <a href="/report.csv" data-sveltekit-reload>Download CSV</a>
  </p>
</main>
