# @beacon/tracker

The zero-install `<script>` tracker for sites without a build step. It is the
[`@tbdhdev/beacon-sdk`](../sdk/README.md) core bundled into one minified file, configured from the
script tag's `data-*` attributes and exposed as `window.beacon`.

The [ingest service](../../services/ingest/README.md) embeds the bundle and serves it at
`<INGEST_PREFIX>/<script name>` (default `/x/s.js`). When serving it, ingest swaps the
`__BEACON_EVENT_PATH__` placeholder for the live event path.

## Usage

Copy the snippet from the dashboard: the website's **Settings** tab, under **Tracking code**.
It looks like this:

```html
<script
  defer
  src="https://beacon.example.com/x/s.js"
  data-website-id="your-website-uuid"
  data-outbound="true"
></script>
```

| Attribute           | What it does                                                               |
| :------------------ | :------------------------------------------------------------------------- |
| `data-website-id`   | Required. Without it the script does nothing.                              |
| `data-outbound`     | `"true"` tracks clicks on links to other hosts.                            |
| `data-downloads`    | `"true"` tracks clicks on file links.                                      |
| `data-web-vitals`   | `"true"` sends LCP, INP, CLS and TTFB, and the element behind the first 3. |
| `data-not-found`    | `"true"` records pages answered with a 404.                                |
| `data-forms`        | `"true"` records form submits, not the fields.                             |
| `data-errors`       | `"true"` sends uncaught JavaScript errors.                                 |
| `data-hash-routing` | `"true"` records `/#/pricing` as `/pricing`.                               |

Pageviews, including client-side navigations, are recorded automatically. Calls to
`beacon.track()`, `beacon.identify()`, `beacon.page()` and `beacon.notFound()` made before the
script loads are queued by the dashboard's stub and replayed. [`beacon.d.ts`](beacon.d.ts) gives you
autocomplete for `window.beacon`; copy it into your project.

## Development

```bash
pnpm --filter @beacon/tracker build
```

This writes `dist/tracker.js` and copies it to
`services/ingest/internal/handler/assets/tracker.js`. In `pnpm dev:docker` a watcher rebuilds
it on change and ingest reloads.

```bash
pnpm --filter @beacon/tracker test
```

The tests build the bundle first and run against it. One of them fails when the bundle grows past
4 KB gzipped.
