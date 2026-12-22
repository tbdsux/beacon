// Beacon analytics — copy this file into your project for `window.beacon` autocomplete.
type BeaconProps = Record<string, string | number | boolean>;

interface BeaconApi {
  /** Track a custom event, e.g. `beacon.track("signup_clicked", { plan: "pro" })`. */
  track(name: string, props?: BeaconProps): void;
  /** Opt-in identification for your own logged-in apps. Kept in memory only. */
  identify(distinctId: string, traits?: BeaconProps): void;
  /** Record a pageview manually (SPA navigations are tracked automatically). */
  page(path?: string): void;
  /** Report that the current page does not exist, e.g. from a single-page app's "not found" route. */
  notFound(): void;
}

interface Window {
  beacon?: BeaconApi & { q?: unknown[][] };
}
