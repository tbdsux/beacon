import { useIsRouting, useLocation } from "@solidjs/router";
import * as Solid from "solid-js";
import { type BeaconConfig, init, page } from "./index.js";

const { createReaction, untrack } = Solid;
// Solid 2 only (Solid 1 has no onSettled): runs once the enclosing <Loading> boundary shows its
// content, so the first pageview gets the first route's title even when that route is async.
const { onSettled } = Solid as { onSettled?: typeof Solid.onSettled };

/**
 * Starts Beacon in the browser and records a pageview per Solid Router location change. Render
 * it once inside the router, e.g. in the root layout. Works on Solid 1 (SolidStart) and Solid 2.
 * Nothing runs during SSR.
 */
export function Beacon(props: Omit<BeaconConfig, "autoPageviews">): null {
  const location = useLocation();
  const isRouting = useIsRouting();
  const url = () => location.pathname + location.search;
  // <Title> (Solid's head registry) writes in a microtask queued by the same pass.
  const record = () => setTimeout(() => page(), 0);
  // createReaction works the same in Solid 1 and 2 (createEffect and onMount don't). It fires once
  // per change, after the new route rendered, so it re-arms itself each time. Its callbacks keep
  // block bodies: Solid 2 treats a returned value as a cleanup.
  const track = createReaction(() => {
    record();
    track(url);
  });
  // The first page waits out a navigation in flight: a <Beacon> in a layout mounts while the
  // router is still loading that route, and a redirect on load is not a page of its own.
  const settled = createReaction(() => {
    if (untrack(isRouting)) {
      settled(isRouting);
    } else {
      record();
    }
  });

  // Read once, like init() itself: later prop changes are ignored.
  init(untrack(() => ({ ...props, autoPageviews: false })));
  track(url);

  // init() and page() do nothing during SSR, but skip the timer there too.
  if (typeof window !== "undefined") {
    const first = () =>
      setTimeout(() => {
        if (untrack(isRouting)) {
          settled(isRouting);
        } else {
          page();
        }
      }, 0);

    if (onSettled) {
      onSettled(() => {
        first();
      });
    } else {
      first();
    }
  }

  return null;
}
