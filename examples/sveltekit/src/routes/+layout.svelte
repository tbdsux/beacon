<script lang="ts">
  import { initBeacon } from "@tbdhdev/beacon-sdk/sveltekit";

  let { children } = $props();

  // Runs afterNavigate under the hood: one pageview after hydration and after every navigation.
  initBeacon({
    websiteId: "00000000-0000-4000-8000-00000000beac",
    endpoint: "http://localhost:8080/x/e",
    outbound: true,
    downloads: true,
    webVitals: true,
    notFound: true,
    forms: true,
    errors: true,
  });
</script>

<nav>
  <a href="/">Home</a> · <a href="/pricing">Pricing</a> ·
  <a href="/pricing?plan=pro">Pricing (pro)</a>
</nav>

{@render children()}
