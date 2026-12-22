# @tbdhdev/beacon-sdk

Privacy-friendly Beacon analytics for apps built with a framework: React, Next.js, TanStack Router
and Start, Vue, Nuxt, Svelte, SvelteKit, Solid, SolidStart and Astro. Pageviews, custom events, outbound
links, downloads, time and scroll depth, 404 pages, form submits, JavaScript errors and Core Web
Vitals, sent straight to your self-hosted Beacon instance.
Nothing is stored in cookies or localStorage.

Not using a framework? Paste the zero-install `<script>` snippet from the dashboard instead.
It runs the same tracker without a build step.

## Install

```bash
npm install @tbdhdev/beacon-sdk
```

The integrations support the current major version of each framework: React 19 (Next.js 16),
Vue 3.5, Nuxt 4, SvelteKit 3 with Svelte 5, Solid 2 with Solid Router 2, Solid 1.9 with Solid
Router 0.16 (what SolidStart 2 runs on), TanStack Router and Start 1, and Astro 7. Older versions
are not supported.

## Quick start

Call `init()` once in code that runs in the browser:

```ts
import { init } from "@tbdhdev/beacon-sdk";

init({
  websiteId: "your-website-uuid",
  endpoint: "https://beacon.example.com/x/e",
});
```

That records the first pageview and every client-side navigation (`pushState`, back/forward,
and `replaceState` to another path). Your website id and event URL are in the dashboard, on
the website's **Settings** tab under **Tracking code**.

## Options

| Option          | Default  | What it does                                                                                                                                                                         |
| :-------------- | :------- | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `websiteId`     | required | Website id from the dashboard.                                                                                                                                                       |
| `endpoint`      | `/x/e`   | Event URL: your Beacon origin + ingest prefix + event path. Relative URLs resolve against the page. If you rename the event path in Settings → Tracking, update it here.             |
| `autoPageviews` | `true`   | Record pageviews from the browser history. Set `false` to call `page()` from your router.                                                                                            |
| `outbound`      | `false`  | Track clicks on links to other hosts.                                                                                                                                                |
| `downloads`     | `false`  | Track clicks on file links (`pdf`, `zip`, `csv`, `docx`, `mp4`, ...).                                                                                                                |
| `webVitals`     | `false`  | Send LCP, INP, CLS and TTFB when the page is hidden, and CLS and INP again if they grow. The first three come with the element behind them.                                          |
| `notFound`      | `false`  | Record pages the server answers with a 404 or 410. Safari doesn't tell scripts the status: call `notFound()` there, and in single-page apps.                                         |
| `forms`         | `false`  | Record form submits by the form's `id`, `name` or action path. Never reads the fields.                                                                                               |
| `errors`        | `false`  | Send uncaught JavaScript errors and unhandled promise rejections, at most 10 different ones per page load.                                                                           |
| `hashRouting`   | `false`  | The app routes in the URL hash (`/#/pricing`, e.g. Vue's `createWebHashHistory`, React Router's `HashRouter`): record `/pricing` as the page. Also set it in framework integrations. |

## API

```ts
import { identify, notFound, page, track } from "@tbdhdev/beacon-sdk";

track("signup_clicked", { plan: "pro" }); // custom event; prop values: string | number | boolean
identify("user_123", { plan: "pro" }); // opt-in, for your own logged-in users; kept in memory only
page(); // record a pageview for the current URL, or page("/virtual/path")
notFound(); // record that the current page does not exist, e.g. from your not-found route
```

Everything the options turn on, and `notFound()`, must also be on in the website's settings:
Beacon ignores what a website has turned off.

- **SSR-safe.** Every function is a no-op on the server, so importing the SDK in shared code
  is fine.
- **Call order doesn't matter.** `track()`, `identify()`, `page()` and `notFound()` calls made
  before `init()` are queued and sent right after it.
- **`init()` runs once.** Later calls are ignored, so React Strict Mode and remounts are safe.
- **Repeated pageviews are skipped.** `page()` for the page already recorded (same path and
  query) does nothing. Campaign params (`utm_*`, `gclid`, `fbclid`, `msclkid`) don't count, so
  removing them after landing is not a new page. With automatic pageviews, `replaceState` on the
  same path (filters synced to the URL) updates the URL without a pageview.
- **What counts as a view.** A page the browser prerenders sends nothing until the visitor
  actually opens it. A page restored from the back/forward cache is recorded again.
- **Link clicks.** `outbound` and `downloads` also catch middle-clicks (open in a new tab), links
  inside open shadow roots (web components), and same-origin `<a download>` links whatever the
  file extension.
- **Time and scroll depth** are measured for every pageview, with no option. Time counts while the
  page is visible, its window has focus and there was input in the last 5 minutes. They are sent
  when the page is hidden or replaced by the next route, and again if the visitor comes back.
- **Errors carry no visitor id**, and query strings and fragments are removed from every URL in
  them. Error messages can still contain what your code puts in them.
- **Web vitals belong to the page load.** In a single-page app they are filed under the page
  that loaded, not the route open when the tab is hidden. Good scores are reported too (a CLS
  of 0, an INP from a fast first interaction). If the visitor comes back and CLS or INP get
  worse, the next hide sends the new values, and the dashboard still counts the page load once.
- **Web vitals name what caused them.** LCP, INP and CLS come with a short selector (tag, id,
  classes, position) for the largest element, the slowest interaction's target and the element
  that shifted most, plus the image URL without its query for LCP. Text and typed values are never
  read. Put `data-beacon-label="Apply coupon"` on an element, or around it, to name it yourself.

### Declarative events

No JavaScript needed: any element with `data-beacon-event` sends an event on click, with each
`data-beacon-prop-*` attribute as a prop.

```html
<button data-beacon-event="signup_clicked" data-beacon-prop-plan="pro">
  Sign up
</button>
```

## Frameworks

### React (Vite, React Router)

A client-only app can start Beacon at module scope. Automatic pageviews pick up React Router
navigations.

```tsx
// main.tsx
import { init } from "@tbdhdev/beacon-sdk";

init({
  websiteId: "your-website-uuid",
  endpoint: "https://beacon.example.com/x/e",
});
```

### Next.js (App Router)

Render `<Beacon>` from `@tbdhdev/beacon-sdk/react` in the root layout. It is a client component, so
the layout can stay a server component. For exact pageviews, turn `autoPageviews` off and
record them from the router:

```tsx
// app/layout.tsx
import { Beacon } from "@tbdhdev/beacon-sdk/react";
import { Suspense, type ReactNode } from "react";
import { Pageviews } from "./pageviews";

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>
        {children}
        <Beacon
          websiteId="your-website-uuid"
          endpoint="https://beacon.example.com/x/e"
          autoPageviews={false}
        />
        {/* useSearchParams() needs a Suspense boundary on statically rendered pages. */}
        <Suspense>
          <Pageviews />
        </Suspense>
      </body>
    </html>
  );
}
```

```tsx
// app/pageviews.tsx
"use client";
import { page } from "@tbdhdev/beacon-sdk";
import { usePathname, useSearchParams } from "next/navigation";
import { useEffect } from "react";

export function Pageviews() {
  const pathname = usePathname();
  const search = useSearchParams().toString();

  useEffect(() => page(), [pathname, search]);

  return null;
}
```

Next.js clears `<title>` on client navigation and sets the new one a moment later. A pageview
that finds the title empty waits for it (up to 1 second), so titles in your reports stay
correct.

`<Beacon>` takes the same props as `init()`. Render it once; later prop changes are ignored.

### Framework integrations

Each integration below starts Beacon once, only in the browser, and records pageviews from the
framework's own navigation event instead of watching the History API, after the new page's
`<title>` is set. They take the same options as `init()` except `autoPageviews`. Import
`track`, `identify` and `page` from `@tbdhdev/beacon-sdk` anywhere, unless noted.

| Framework                        | Import                                | Pageviews from                       |
| :------------------------------- | :------------------------------------ | :----------------------------------- |
| TanStack Router, TanStack Start  | `@tbdhdev/beacon-sdk/tanstack-router` | `router.subscribe("onRendered")`     |
| Vue 3 (Vue Router)               | `@tbdhdev/beacon-sdk/vue`             | `router.afterEach`, after the render |
| Nuxt 4                           | `@tbdhdev/beacon-sdk/nuxt`            | the `page:loading:end` hook          |
| SvelteKit                        | `@tbdhdev/beacon-sdk/sveltekit`       | `afterNavigate`                      |
| Solid, SolidStart (Solid Router) | `@tbdhdev/beacon-sdk/solid`           | `useLocation()` changes              |
| Astro                            | `@tbdhdev/beacon-sdk/astro`           | page load and `astro:page-load`      |

#### TanStack Router and TanStack Start

Pass the router to `initBeacon()` where you create it. It works with the React, Solid and Vue
flavors of TanStack Router. In TanStack Start, `getRouter()` also runs on the server; Beacon
only starts in the browser, and the first pageview is recorded after hydration.

```tsx
import { createRouter } from "@tanstack/react-router";
// src/router.tsx
import { initBeacon } from "@tbdhdev/beacon-sdk/tanstack-router";
import { routeTree } from "./routeTree.gen";

export function getRouter() {
  const router = createRouter({ routeTree });

  initBeacon(router, {
    websiteId: "your-website-uuid",
    endpoint: "https://beacon.example.com/x/e",
  });

  return router;
}
```

Set each route's title with `head: () => ({ meta: [{ title: "..." }] })` and render
`<HeadContent />`.

#### Vue 3

Install the plugin with your router. Without `router`, it behaves like `init()` and follows the
History API.

```ts
// main.ts
import { beacon } from "@tbdhdev/beacon-sdk/vue";

createApp(App)
  .use(router)
  .use(beacon, {
    websiteId: "your-website-uuid",
    endpoint: "https://beacon.example.com/x/e",
    router,
  })
  .mount("#app");
```

```vue
<script setup lang="ts">
import { useBeacon } from "@tbdhdev/beacon-sdk/vue";

const { track } = useBeacon();
</script>

<template>
  <button @click="track('signup_clicked', { plan: 'pro' })">Sign up</button>
</template>
```

Pageviews are recorded on the `nextTick` after `afterEach`, so a title set in another
`afterEach` hook or by the new page's components is already there.

#### Nuxt 4

Add the module and configure it under `beacon`. `useBeacon()` is auto-imported.

```ts
// nuxt.config.ts
export default defineNuxtConfig({
  modules: ["@tbdhdev/beacon-sdk/nuxt"],
  beacon: {
    websiteId: "your-website-uuid",
    endpoint: "https://beacon.example.com/x/e",
  },
});
```

The options become public runtime config, so they can also be set when the app starts instead
of at build time: `NUXT_PUBLIC_BEACON_WEBSITE_ID`, `NUXT_PUBLIC_BEACON_ENDPOINT` and so on.
Nuxt only reads such a variable for a key that exists, so list the key under `beacon` (e.g.
`websiteId: ""`).

The module adds a client-only plugin. It records a pageview on Nuxt's `page:loading:end` hook,
which runs once per navigation (query-only ones included) and on the first load (one that shows
`error.vue` is recorded once it has rendered), and waits for
Nuxt to write the `useHead()` title. Router hooks run too early: they see the previous page's
title.

#### Svelte (without SvelteKit)

Svelte has no router of its own, so call `init()` before mounting. Automatic pageviews follow
any router that uses the History API, and back/forward pageviews wait for the app to render.

```ts
// main.ts
import { init } from "@tbdhdev/beacon-sdk";
import { mount } from "svelte";
import App from "./app.svelte";

init({
  websiteId: "your-website-uuid",
  endpoint: "https://beacon.example.com/x/e",
});
mount(App, { target: document.querySelector("#app")! });
```

#### SvelteKit

Call `initBeacon()` from the root layout. It uses `afterNavigate`, so it must run during
component initialization. During SSR it does nothing.

```svelte
<!-- src/routes/+layout.svelte -->
<script lang="ts">
  import { initBeacon } from "@tbdhdev/beacon-sdk/sveltekit";

  let { children } = $props();

  initBeacon({ websiteId: "your-website-uuid", endpoint: "https://beacon.example.com/x/e" });
</script>

{@render children()}
```

This entry imports `$app/navigation`, so its export carries a `svelte` condition. That tells
`vite-plugin-svelte` to bundle it for SSR instead of leaving it to Node.

#### Solid and SolidStart

Render `<Beacon>` once inside the router, for example in the root layout. It works on Solid 2
with Solid Router 2, and on Solid 1.9 with Solid Router 0.16, which SolidStart 2 runs on. With
Solid 2 and Solid Router 2:

```tsx
import { createRouter } from "@solidjs/router";
import { Beacon } from "@tbdhdev/beacon-sdk/solid";
import { Loading } from "solid-js";

const Router = createRouter({ routes });

render(
  () => (
    <Router>
      {(props) => (
        <Loading fallback={<p>Loading…</p>}>
          <Beacon
            websiteId="your-website-uuid"
            endpoint="https://beacon.example.com/x/e"
          />
          {props.children}
        </Loading>
      )}
    </Router>
  ),
  document.querySelector("#app")!,
);
```

On Solid 2, keep `<Beacon>` inside the `<Loading>` that wraps your routes: the first pageview then
waits until the first route has loaded, so it carries that page's title even when the route loads
data first. Outside that boundary, it would send the title from your HTML instead.

With Solid 1.9 and Solid Router 0.16, render it in `<Router root={...}>`. In SolidStart, that is
`src/app.tsx`:

```tsx
import { MetaProvider } from "@solidjs/meta";
import { Router } from "@solidjs/router";
import { FileRoutes } from "@solidjs/start/router";
import { Beacon } from "@tbdhdev/beacon-sdk/solid";
import { Suspense } from "solid-js";

export default function App() {
  return (
    <Router
      root={(props) => (
        <MetaProvider>
          <Beacon
            websiteId="your-website-uuid"
            endpoint="https://beacon.example.com/x/e"
          />
          <Suspense>{props.children}</Suspense>
        </MetaProvider>
      )}
    >
      <FileRoutes />
    </Router>
  );
}
```

The first pageview is recorded after hydration, once a navigation in flight has finished (a
redirect on load counts only its target); nothing runs during SSR. The export carries a `solid`
condition, so the Solid Vite plugin bundles it for SSR instead of leaving it to Node, which would
load a second copy of Solid Router.

Solid Router handles same-origin links itself, so give file links a `download` attribute
(`<a href="/report.csv" download>`); otherwise the router navigates to them.

#### Astro

Add the integration. It injects a small script into every page that records the page load
and, with `<ClientRouter />` (View Transitions), every `astro:page-load`.

```js
// astro.config.mjs
import beacon from "@tbdhdev/beacon-sdk/astro";
import { defineConfig } from "astro/config";

export default defineConfig({
  integrations: [
    beacon({
      websiteId: "your-website-uuid",
      endpoint: "https://beacon.example.com/x/e",
    }),
  ],
});
```

With `<ClientRouter />`, page scripts run only once, so bind DOM listeners in an
`astro:page-load` handler.

### Other frameworks

Call `init()` once from client-only code. Automatic pageviews follow any router that uses the
History API.

## Sending events through your own site

Ad blockers refuse requests to hosts and paths they know serve analytics. A full-stack app (Next.js,
TanStack Start, ...) can send events to one of its own routes instead, which forwards them to
Beacon from your server:

1. In **Settings → API keys**, create a key with the `write:events` scope for this website. Keep
   it in a server-only env var such as `BEACON_API_KEY`.
2. Add a route that passes the request to `proxyBeacon()` from `@tbdhdev/beacon-sdk/server`. Any path
   works; avoid words blockers look for, such as `analytics`, `track`, `collect` or `beacon`.
3. Set the browser SDK's `endpoint` to that path.

Next.js (App Router):

```ts
// app/api/e/route.ts
import { forwardedFor, proxyBeacon } from "@tbdhdev/beacon-sdk/server";

export function POST(request: Request) {
  return proxyBeacon(request, {
    endpoint: "https://beacon.example.com/x/e",
    apiKey: process.env.BEACON_API_KEY!,
    // Right on Vercel; see "The visitor's IP" below for other hosts.
    clientIp: forwardedFor(request),
  });
}
```

```tsx
<Beacon websiteId="your-website-uuid" endpoint="/api/e" autoPageviews={false} />
```

TanStack Start:

```ts
import { createFileRoute } from "@tanstack/react-router";
// src/routes/api/e.ts
import { forwardedFor, proxyBeacon } from "@tbdhdev/beacon-sdk/server";

export const Route = createFileRoute("/api/e")({
  server: {
    handlers: {
      POST: ({ request }) =>
        proxyBeacon(request, {
          endpoint: "https://beacon.example.com/x/e",
          apiKey: process.env.BEACON_API_KEY!,
          // Right on Vercel; see "The visitor's IP" below for other hosts.
          clientIp: forwardedFor(request),
        }),
    },
  },
});
```

```ts
initBeacon(router, { websiteId: "your-website-uuid", endpoint: "/api/e" });
```

Any route handler that gets a standard `Request` works the same way: SvelteKit `+server.ts`, Astro
endpoints, Remix, Hono, Bun and Deno. Read the env var inside the handler, as above: on Cloudflare
and other edge runtimes it is only set per request.

The proxy forwards the body and the browser headers Beacon reads (`User-Agent`,
`Accept-Language`, `Origin`, `DNT`, `Sec-GPC`), never cookies. Beacon then handles the event as
if the browser had sent it: the same visitor, bot filtering, Do Not Track and allowed hostnames,
with rate limits per visitor (IPv6 per /56) rather than for your whole server. A ceiling per API
key (`RATE_LIMIT_PER_KEY` on the Beacon server, default 1000 requests per second) guards against
abuse, and one IPv6 /48 gets a tenth of it. Keep it above your peak traffic: visitors from enough
different networks could use it up.

### The visitor's IP

The key vouches for the IP you pass as `clientIp`, so take it from a source your host guarantees.
`forwardedFor(request)` reads the last `x-forwarded-for` entry. That is right on Vercel and behind
a proxy that sets or appends to the header, such as Caddy, or Nginx with
`proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;`. With nothing in front (`next start`,
Bun, Deno or Node exposed directly), visitors can send their own `x-forwarded-for` to fake their IP
and country and dodge the per-visitor limit, so use another source. (`next start` fills the header
from the socket only when the visitor sent none, so it needs a proxy in front.)

| Where                                    | `clientIp`                                           |
| :--------------------------------------- | :--------------------------------------------------- |
| Vercel, or behind Caddy or Nginx         | `forwardedFor(request)`                              |
| Cloudflare                               | `request.headers.get("cf-connecting-ip")`            |
| Netlify                                  | `request.headers.get("x-nf-client-connection-ip")`   |
| Fly.io                                   | `request.headers.get("fly-client-ip")`               |
| TanStack Start on Node, nothing in front | `getRequestIP()` from `@tanstack/react-start/server` |
| SvelteKit                                | `getClientAddress()` from the request event          |
| `Bun.serve`, nothing in front            | `server.requestIP(request)?.address`                 |
| `Deno.serve`, nothing in front           | `info.remoteAddr.hostname`                           |

Without an IP (`clientIp` left out, `null`, or a lookup that comes back empty), visitors are told
apart only by user agent, with no country, and all of them share a tenth of the key's ceiling, so
one client sending junk can use it up. `proxyBeacon()` warns once in your server log when that
happens.

The route answers with Beacon's status (`202` when accepted) and no body, `500` when `endpoint` or
`apiKey` is missing, and `502` when Beacon can't be reached within `timeoutMs` (default `5000`).
Your Beacon server must be as recent as this SDK: an older one counts proxied events as server
events, all under one visitor.

## Excluding your own visits

Open your site once with `#beacon-ignore=true` at the end of the URL. That browser stops
sending events until you open it with `#beacon-ignore=false`. This is the only thing Beacon
ever writes to storage.

## Server-side events

`@tbdhdev/beacon-sdk/server` sends events from anything with `fetch`: Node, Bun, Deno, edge
functions, route handlers, server actions, workers and CI. It authenticates with an API key,
so create one in **Settings → API keys** with the `write:events` scope and keep it in a
server-only env var. Never import this entry into browser code.

```ts
import { createBeaconServer } from "@tbdhdev/beacon-sdk/server";

const beacon = createBeaconServer({
  websiteId: "your-website-uuid",
  endpoint: "https://beacon.example.com/x/e",
  apiKey: process.env.BEACON_API_KEY!,
});

await beacon.track("purchase", { amount: 49, currency: "USD" });
await beacon.identify("user_123", { plan: "pro" });
```

Every call takes an optional last argument with request details. Forward the end user's IP
and user agent so the event counts toward their visit, with the same browser, OS and country
as their pageviews. The IP is only used for the visitor hash and the country, and
is never stored. Your server's own IP, user agent and language are never used: events sent
without these details (from a cron job or a webhook) are grouped under one anonymous visitor
with no browser, country or language.

```ts
// e.g. in a Next.js route handler
export async function POST(request: Request) {
  await beacon.track(
    "checkout_completed",
    { amount: 49 },
    {
      url: request.headers.get("referer") ?? undefined,
      // Your proxy appends the address it saw: earlier entries come from the client and can be forged.
      ip: request.headers.get("x-forwarded-for")?.split(",").at(-1)?.trim(),
      userAgent: request.headers.get("user-agent") ?? undefined,
      distinctId: "user_123",
    },
  );

  return new Response(null, { status: 204 });
}
```

| Context field                   | What it does                                                            |
| :------------------------------ | :---------------------------------------------------------------------- |
| `url`                           | Page the event belongs to (absolute URL). Shows up as the event's page. |
| `ip`                            | End user's IP, for the visitor hash and country.                        |
| `userAgent`                     | End user's `user-agent`, for the visitor hash, browser, OS and device.  |
| `distinctId`                    | Your own user id, like `identify()` in the browser.                     |
| `title`, `referrer`, `language` | Optional page details.                                                  |

Take `ip` from what your own proxy or platform sets. The example reads the last
`x-forwarded-for` entry, which is right behind exactly one proxy that appends to the header;
behind more hops, or on a platform with its own client IP header, use that instead. Never use
the first entry: any client can send its own `x-forwarded-for`.

Calls return a promise that rejects when Beacon refuses the event: `401` for an unknown key or
one without the `write:events` scope, `403` for an expired key or one that doesn't cover this
website, `404` for an unknown website, `400` for an invalid event. Events that Beacon deliberately skips (excluded
IPs or paths) still resolve. A request that takes longer than `timeoutMs` (default `5000`, set
it in `createBeaconServer()`) is abandoned and rejects too. To keep analytics out of your response time, don't `await` the
call; catch its error instead, or hand it to your platform's `waitUntil()` on edge runtimes:

```ts
beacon.track("signup", { plan: "pro" }).catch(console.error);
```

Without the SDK, `POST` the same JSON to the event URL with `Authorization: Bearer <key>`. The
dashboard's **Server & CI** tab has ready-made `fetch` and `curl` snippets.

## License

MIT
