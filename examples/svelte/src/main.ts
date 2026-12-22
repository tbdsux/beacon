import { init } from "@tbdhdev/beacon-sdk";
import { mount } from "svelte";
import App from "./app.svelte";

// Svelte without SvelteKit has no router of its own, so pageviews follow the History API.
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

mount(App, { target: document.querySelector("#app")! });
