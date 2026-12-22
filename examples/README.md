# Example sites

Local sites for testing Beacon end to end. Each one reports to the local ingest service under a
fixed `localhost` website.

| App                                  | URL                   | What it exercises                                                                 |
| :----------------------------------- | :-------------------- | :-------------------------------------------------------------------------------- |
| `next` (Next.js 16)                  | http://localhost:3001 | `@tbdhdev/beacon-sdk/react` in the layout, `page()`, a `proxyBeacon()` route      |
| `react-vite` (React 19)              | http://localhost:3002 | `@tbdhdev/beacon-sdk` `init()` in a Vite SPA, automatic history pageviews         |
| `astro` (Astro 7)                    | http://localhost:3003 | `@tbdhdev/beacon-sdk/astro` integration, View Transitions (`<ClientRouter />`)    |
| `tanstack-router` (React)            | http://localhost:3004 | `@tbdhdev/beacon-sdk/tanstack-router` in a Vite SPA, `onRendered` pageviews       |
| `tanstack-start` (React Start 1)     | http://localhost:3005 | The same adapter from `getRouter()`, SSR, a `proxyBeacon()` route                 |
| `svelte` (Svelte 5)                  | http://localhost:3006 | `init()` in a Vite SPA without a router of its own, history pageviews             |
| `sveltekit` (SvelteKit 3)            | http://localhost:3007 | `@tbdhdev/beacon-sdk/sveltekit` in the root layout, `afterNavigate` pageviews     |
| `vue` (Vue 3, Vue Router 5)          | http://localhost:3008 | `@tbdhdev/beacon-sdk/vue` plugin with the router, `useBeacon()`                   |
| `nuxt` (Nuxt 4)                      | http://localhost:3009 | `@tbdhdev/beacon-sdk/nuxt` module, `page:loading:end` pageviews, `useHead` titles |
| `solid` (Solid 2, Solid Router 2)    | http://localhost:3010 | `<Beacon>` from `@tbdhdev/beacon-sdk/solid`, `<Title>` from `@solidjs/meta`       |
| `solidstart` (SolidStart 2, Solid 1) | http://localhost:3013 | The same `<Beacon>` in the router root on Solid 1, SSR and hydration              |
| `html` (no framework)                | http://localhost:3011 | Zero-install `<script>` snippet, full page loads, pre-load queue                  |
| `server` (Node, `node:http`)         | http://localhost:3012 | `@tbdhdev/beacon-sdk/server` with an API key, forwarded IP and user agent         |

Each browser app's home page has the same event playground: `track()`, a `data-beacon-event`
button, `identify()`, an outbound link and a file download. Every browser app also has `/pricing` and
`/pricing?plan=pro`, and each route sets its own `<title>`, so you can check that pageviews carry
the right path, query and title. Web vitals are sent when the tab is hidden (again if CLS or INP
grow after you come back).

`html` also has a form, a button that throws an error and one that calls `notFound()`.

`server` is different: its page loads no tracker. Its forms post to the server, which sends
`identify` + `signup` or `purchase` from Node with `@tbdhdev/beacon-sdk/server`.

`next` and `tanstack-start` send events through their own site: the browser posts to `/api/e`,
and that route forwards them to ingest with `proxyBeacon()` from `@tbdhdev/beacon-sdk/server`.

These three need an API key:

1. In the dashboard, **Settings → API keys**, create a key for **Local examples** with the
   `write:events` scope.
2. Copy `.env.example` to `.env` in `examples/server`, `examples/next` and
   `examples/tanstack-start`, and paste the key into each. `.env` is gitignored.

Without a key the `server` page says so and its forms report `apiKey is missing` instead of
sending; in `next` and `tanstack-start`, `/api/e` answers `500 Beacon proxy: apiKey is missing`.

## Run

```bash
pnpm dev:docker                                  # dashboard :3000, ingest :8080
pnpm --filter @beacon/scripts example-site       # once, after finishing dashboard setup
pnpm install && pnpm dev:examples                # on the host, not in Docker
```

Then open **Local examples** in the dashboard, or query ClickHouse directly:

```bash
docker compose -f docker-compose.dev.yml exec -T clickhouse clickhouse-client -u beacon --password beacon -q "SELECT event_type, event_name, url_path, url_query, page_title FROM analytics.events WHERE website_id = '00000000-0000-4000-8000-00000000beac' AND created_at > now() - INTERVAL 15 MINUTE ORDER BY created_at"
```

`event_type`: 1 pageview, 2 custom event, 3 identify, 4 outbound, 5 download, 6 time and scroll depth
of a pageview (sent when it is hidden or replaced), 7 not found, 8 form submit. JavaScript errors are in
`analytics.js_errors`.

**Local examples** has every tracking setting on, but an example site registered before a setting was
added keeps what it had: turn the new ones on in its **Settings** tab.

## Two ways to install

**Frameworks: `@tbdhdev/beacon-sdk`** (`packages/sdk`). Every app except `html` depends on it with
`workspace:*` and gets its built `dist/`, like an npm install would (Vite still bundles a linked
workspace package for SSR, which an npm install only gets from export conditions such as `solid`
and `svelte`). `pnpm dev:examples` keeps
`dist/` fresh with `tsc --watch`; the Nuxt module is loaded once at startup, so restart `nuxt`
after changing `packages/sdk/src/nuxt.ts`.

```ts
import { identify, init, page, track } from "@tbdhdev/beacon-sdk";

init({
  websiteId: "00000000-0000-4000-8000-00000000beac",
  endpoint: "http://localhost:8080/x/e", // ingest origin + prefix + event path
  outbound: true,
  downloads: true,
  webVitals: true,
  notFound: true,
  forms: true,
  errors: true,
  autoPageviews: true, // false: call page() from your router instead
});
```

`init()` is a no-op during SSR, and calls made before it are queued. The framework integrations
(`/tanstack-router`, `/vue`, `/nuxt`, `/sveltekit`, `/solid`, `/astro`) wrap it with
`autoPageviews: false` and record pageviews from the router. `/react`'s `<Beacon>` is `init()` as a
component: pass `autoPageviews={false}` and call `page()` from your router, as the Next example does. Setup for each one is in
[`packages/sdk/README.md`](../packages/sdk/README.md#frameworks).

Next empties `<title>` on each client navigation and streams the new one in a moment later, so a
pageview that finds the title empty waits for it (up to 1s). Nuxt and Solid write the new title
just after their navigation hooks, so their integrations wait one task before recording.

**No framework: the zero-install script** (`packages/tracker`, the same core bundled as one
file). ingest serves it at `http://localhost:8080/x/s.js`. `html` loads it with a `<script>` tag
after the dashboard's queue stub, so `beacon.track()` calls made before it loads are replayed.

The website id `00000000-0000-4000-8000-00000000beac` is hardcoded in each app and in
`infra/scripts/example-site.ts`. If you rename the tracker script or event path in
Settings → Tracking, update the script URL and `endpoint` here too.
