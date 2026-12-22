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
| `notFound`      | `false`  | Record pages the server answers with a 404 or 410. See [404 pages](#404-pages).                                                             |
| `forms`         | `false`  | Record form submits. See [Form submits](#form-submits).                                                                                     |
| `errors`        | `false`  | Send uncaught [JavaScript errors](/dashboard/errors/) and unhandled promise rejections.                                                     |
| `hashRouting`   | `false`  | The app routes in the URL hash (`/#/pricing`): record `/pricing` as the page.                                                               |

`outbound`, `downloads`, `webVitals`, `notFound`, `forms` and `errors` must also be on in the
website's [settings](/dashboard/website-settings/): Beacon ignores what a website has turned off.

## API

```ts
import { identify, notFound, page, track } from "@tbdhdev/beacon-sdk";

track("signup_clicked", { plan: "pro" }); // prop values: string, number or boolean
identify("user_123", { plan: "pro" }); // opt-in, for your own signed-in users; kept in memory only
page(); // record a pageview for the current URL, or page("/virtual/path")
notFound(); // record that the current page does not exist
```

To record revenue, send it with any event as `revenue`, a number, and `currency`, a three-letter
code. It shows up on the [Revenue](/dashboard/revenue/) tab:

```ts
track("purchase", { revenue: 49.9, currency: "EUR" });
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

## Time and scroll depth

For every pageview the SDK measures how long the page was visible and in use, and how far down it
was seen. This is always on and feeds **Visit duration** and
[**Page engagement**](/dashboard/overview/#page-engagement). It sends a report when the page is
hidden, closed or replaced by the next route, and another one if the visitor comes back.

- Time counts while the page is visible and its window has focus. It pauses after 5 minutes
  without a scroll, click or key press, so a video watched for longer counts as 5 minutes.
- Scroll depth is the share of the page's height that was on screen. A page that fits the window
  is 100%. An app that scrolls inside an element instead of the page is always 100%.
- A report that arrives more than 24 hours after its pageview is dropped.

## 404 pages

The `notFound` option reads the status the server answered with, in Chrome and Edge 109, Firefox
129, Opera 95 and Samsung Internet 21 or later. **Safari doesn't tell scripts the status.**

A single-page app usually answers every URL with status 200, so call `notFound()` from its
not-found route. It works in every browser, with or without the option, and counts once per page:

```tsx
import { notFound } from "@tbdhdev/beacon-sdk";
import { useEffect } from "react";

export function NotFoundPage() {
  useEffect(() => notFound(), []);

  return <h1>Page not found</h1>;
}
```

Leave the option off when your host serves a single-page app through a 404 page, as GitHub Pages
does: every deep link answers with a 404 there.

## Form submits

The `forms` option records each submit under the form's `id`, else its `name`, else the path of
its `action`. It never reads the fields. A submit your code handles itself with
`preventDefault()` counts too. Two kinds aren't seen: `form.submit()` called from a script, because
the browser fires no event for it (use `requestSubmit()`), and forms inside a shadow root.

## Blocked by ad blockers?

A full-stack app can send events through one of its own routes instead. See
[Sending events through your own site](/tracking/server/#sending-events-through-your-own-site).
