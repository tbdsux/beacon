<script setup lang="ts">
// useBeacon() is auto-imported by the @tbdhdev/beacon-sdk/nuxt module.
const { identify, track } = useBeacon();

useHead({ title: "Beacon × Nuxt" });
</script>

<template>
  <main>
    <h1>Nuxt 4 (SSR)</h1>
    <p>Pageviews come from the Nuxt router, once the new page is rendered.</p>
    <h2>Event playground</h2>
    <button type="button" @click="track('signup_clicked', { plan: 'pro' })">
      track()
    </button>
    {{ " " }}
    <button
      type="button"
      data-beacon-event="cta_clicked"
      data-beacon-prop-location="hero"
    >
      data-beacon-event
    </button>
    {{ " " }}
    <button type="button" @click="identify('user_123', { plan: 'pro' })">
      identify()
    </button>
    <p>
      <a href="https://github.com" target="_blank" rel="noreferrer"
        >Outbound link</a
      >
      · <a href="/report.csv">Download CSV</a>
    </p>
  </main>
</template>
