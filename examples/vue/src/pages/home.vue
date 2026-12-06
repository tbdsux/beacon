<script setup lang="ts">
import { useBeacon } from "@tbdhdev/beacon-sdk/vue";

const { identify, track } = useBeacon();
</script>

<template>
  <main>
    <h1>Vue 3 (Vue Router)</h1>
    <p>Pageviews come from router.afterEach.</p>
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
