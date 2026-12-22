import { nextTick, type Plugin } from "vue";
import {
  type BeaconConfig,
  identify,
  init,
  notFound,
  page,
  track,
} from "./index.js";

/** The parts of a Vue Router instance that Beacon uses. */
interface VueRouter {
  afterEach(
    hook: (to: unknown, from: unknown, failure?: unknown) => void,
  ): () => void;
  isReady(): Promise<unknown>;
}

export interface BeaconVueOptions extends BeaconConfig {
  /** Record a pageview after each Vue Router navigation instead of watching the History API. */
  router?: VueRouter;
}

/** Vue plugin: `app.use(beacon, { websiteId, endpoint, router })`. Safe during SSR. */
export const beacon: Plugin<[BeaconVueOptions]> = {
  install(app, { router, ...config }) {
    // Nothing to record during SSR.
    if (typeof window === "undefined") {
      return;
    }

    if (!router) {
      init(config);

      return;
    }

    init({ ...config, autoPageviews: false });

    // After nextTick the new route has rendered and every afterEach hook (e.g. one setting
    // document.title) has run.
    const record = () => void nextTick(() => page());

    // A failed navigation never rendered. A back/forward one a guard aborted still shows the
    // refused URL until the router's history.go() undoes it.
    app.onUnmount(
      router.afterEach((_to, _from, failure) => {
        if (!failure) {
          record();
        }
      }),
    );
    // Covers an initial navigation that finished before the plugin was installed. If it failed (a
    // guard threw), the app handles that error: it must not become an unhandled rejection here.
    void router.isReady().then(record, () => undefined);
  },
};

/** `track`, `identify`, `page` and `notFound` for `<script setup>` and composables. */
export function useBeacon() {
  return { track, identify, page, notFound };
}
