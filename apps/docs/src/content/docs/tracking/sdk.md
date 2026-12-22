---
title: JavaScript SDK
description: Install @tbdhdev/beacon-sdk in an app with a build step.
---

`@tbdhdev/beacon-sdk` is the same tracker as the [script tag](/tracking/script/), as a package. Use it
in apps with a build step; it has [integrations](/tracking/frameworks/) for the common
frameworks.

```bash
npm install @tbdhdev/beacon-sdk
```

## Quick start

Call `init()` once in code that runs in the browser:

```ts
import { init } from "@tbdhdev/beacon-sdk";

init({
  websiteId: "your-website-uuid",
  endpoint: "https://beacon.example.com/x/e",
});
```

That records the first pageview and every client-side navigation (`pushState`, back and
forward, and `replaceState` to another path). The website id and event URL are on the website's
**Settings** tab under **Tracking code**.

## Options

| Option          | Default  | What it does                                                                                                                                |
| :-------------- | :------- | :------------------------------------------------------------------------------------------------------------------------------------------ |
| `websiteId`     | required | Website id from the dashboard.                                                                                                              |
| `endpoint`      | `/x/e`   | Event URL: your Beacon origin, the ingest prefix and the event path. Relative URLs resolve against the page.                                |
| `autoPageviews` | `true`   | Record pageviews from the browser history. Set `false` to call `page()` from your router.                                                   |
| `outbound`      | `false`  | Track clicks on links to other hosts.                                                                                                       |
| `downloads`     | `false`  | Track clicks on file links (`pdf`, `zip`, `csv`, `docx`, `mp4`, ...).                                                                       |
| `webVitals`     | `false`  | Send LCP, INP, CLS and TTFB when the page is hidden, and CLS and INP again if they grow. The first three come with the element behind them. |
| `hashRouting`   | `false`  | The app routes in the URL hash (`/#/pricing`): record `/pricing` as the page.                                                               |

## API

```ts
import { identify, page, track } from "@tbdhdev/beacon-sdk";

track("signup_clicked", { plan: "pro" }); // prop values: string, number or boolean
identify("user_123", { plan: "pro" }); // opt-in, for your own signed-in users; kept in memory only
page(); // record a pageview for the current URL, or page("/virtual/path")
```

- **SSR-safe.** Every function does nothing on the server, so importing the SDK in shared code
  is fine.
- **Call order doesn't matter.** Calls made before `init()` are queued and sent right after it.
- **`init()` runs once.** Later calls are ignored, so React Strict Mode and remounts are safe.
- **Repeated pageviews are skipped.** `page()` for the page already recorded does nothing.
  Campaign parameters (`utm_*`, `gclid`, `fbclid`, `msclkid`) don't count, so removing them
  after landing is not a new page.
- **Prerendered pages** send nothing until the visitor actually opens them. A page restored from
  the back/forward cache is recorded again.
- **Link clicks** include middle-clicks, links inside open shadow roots, and same-origin
  `<a download>` links whatever the file extension.

Elements with `data-beacon-event` send events on click, the same as with the
[script tag](/tracking/script/#without-javascript). `data-beacon-label` names an element in the
list of [elements behind slow scores](/dashboard/web-vitals/#behind-the-slow-scores).

## Blocked by ad blockers?

A full-stack app can send events through one of its own routes instead. See
[Sending events through your own site](/tracking/server/#sending-events-through-your-own-site).
