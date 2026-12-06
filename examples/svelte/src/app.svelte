<script lang="ts">
  import { identify, track } from "@tbdhdev/beacon-sdk";

  // A tiny History API router: Svelte has none built in.
  let path = $state(location.pathname);
  const title = $derived(
    path === "/pricing" ? "Pricing · Beacon × Svelte" : "Beacon × Svelte",
  );

  function navigate(event: MouseEvent) {
    const link = event.currentTarget as HTMLAnchorElement;

    event.preventDefault();
    history.pushState({}, "", link.href);
    path = location.pathname;
  }
</script>

<svelte:window onpopstate={() => (path = location.pathname)} />
<svelte:head><title>{title}</title></svelte:head>

<nav>
  <a href="/" onclick={navigate}>Home</a> ·
  <a href="/pricing" onclick={navigate}>Pricing</a> ·
  <a href="/pricing?plan=pro" onclick={navigate}>Pricing (pro)</a>
</nav>

{#if path === "/pricing"}
  <main>
    <h1>Pricing</h1>
    <p>Free while you test.</p>
  </main>
{:else}
  <main>
    <h1>Svelte 5 (Vite)</h1>
    <p>Client-side navigation between pages should record pageviews.</p>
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
      · <a href="/report.csv">Download CSV</a>
    </p>
  </main>
{/if}
