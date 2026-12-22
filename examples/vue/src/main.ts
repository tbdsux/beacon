import { beacon } from "@tbdhdev/beacon-sdk/vue";
import { createApp } from "vue";
import { createRouter, createWebHistory } from "vue-router";
import App from "./app.vue";
import Home from "./pages/home.vue";
import Pricing from "./pages/pricing.vue";

const router = createRouter({
  history: createWebHistory(),
  routes: [
    { path: "/", component: Home, meta: { title: "Beacon × Vue" } },
    {
      path: "/pricing",
      component: Pricing,
      meta: { title: "Pricing · Beacon × Vue" },
    },
  ],
});

router.afterEach((to) => {
  // Unmatched URLs have no route meta.
  document.title =
    typeof to.meta.title === "string"
      ? to.meta.title
      : "Not found · Beacon × Vue";
});

createApp(App)
  .use(router)
  // With `router`, pageviews come from router.afterEach instead of the History API.
  .use(beacon, {
    websiteId: "00000000-0000-4000-8000-00000000beac",
    endpoint: "http://localhost:8080/x/e",
    outbound: true,
    downloads: true,
    webVitals: true,
    notFound: true,
    forms: true,
    errors: true,
    router,
  })
  .mount("#app");
