---
title: Script tag
description: Track a site with the zero-install script, no build step needed.
---

The script tag is the quickest way to start. It works on any site, framework or not, and needs
no npm install. Copy it from the website's **Settings** tab under **Tracking code**:

```html
<script
  defer
  src="https://beacon.example.com/x/s.js"
  data-website-id="your-website-uuid"
  data-outbound="true"
></script>
```

Put it in the `<head>` of every page. Pageviews are recorded automatically, including
client-side navigations in single-page apps.

## Options

Each option is a `data-*` attribute on the script tag. The dashboard fills them in from the
website's settings.

| Attribute           | What it does                                                                       |
| :------------------ | :--------------------------------------------------------------------------------- |
| `data-website-id`   | Required. Without it the script does nothing.                                      |
| `data-outbound`     | `"true"` tracks clicks on links to other hosts.                                    |
| `data-downloads`    | `"true"` tracks clicks on file links.                                              |
| `data-web-vitals`   | `"true"` sends LCP, INP, CLS and TTFB, and the element behind the first 3.         |
| `data-not-found`    | `"true"` records pages that answer with a 404 or 410. See [404 pages](#404-pages). |
| `data-forms`        | `"true"` records form submits. See [Form submits](/tracking/sdk/#form-submits).    |
| `data-errors`       | `"true"` sends uncaught [JavaScript errors](/dashboard/errors/).                   |
| `data-hash-routing` | `"true"` records `/#/pricing` as `/pricing`.                                       |

With Web Vitals on, `data-beacon-label="Apply coupon"` on any element
[names it](/dashboard/web-vitals/#behind-the-slow-scores) in the list of elements behind slow scores.

## Custom events

The script exposes `window.beacon`:

```js
beacon.track("signup_clicked", { plan: "pro" }); // prop values: string, number or boolean
beacon.identify("user_123", { plan: "pro" }); // your own user id, kept in memory only
beacon.page(); // record a pageview yourself, e.g. beacon.page("/virtual/path")
beacon.notFound(); // record that the current page does not exist
```

Events with `revenue` and `currency` properties also count as [revenue](/dashboard/revenue/).

Calls made before the script loads are lost unless you add the queue stub first. It's under
the script tag on the **Tracking code** card:

```html
<script>
  window.beacon = window.beacon || {
    q: [],
    track(...a) {
      this.q.push(["track", ...a]);
    },
    identify(...a) {
      this.q.push(["identify", ...a]);
    },
    page(...a) {
      this.q.push(["page", ...a]);
    },
    notFound() {
      this.q.push(["notFound"]);
    },
  };
</script>
```

The script replays the queued calls once it loads.

### Without JavaScript

Any element with `data-beacon-event` sends an event when clicked. Each `data-beacon-prop-*`
attribute becomes a property:

```html
<button data-beacon-event="signup_clicked" data-beacon-prop-plan="pro">
  Sign up
</button>
```

## 404 pages

With **404 pages** on in the website's [settings](/dashboard/website-settings/), `data-not-found`
records every page the server answers with status 404 or 410. Your 404 page needs the script tag
too.

The script reads the status from the browser, and Safari doesn't tell it. To count Safari
visitors as well, call `notFound()` on your 404 page, with the
[queue stub](#custom-events) above it. A page that is reported both ways counts once:

```html
<script>
  beacon.notFound();
</script>
```

Single-page apps should [call it from their not-found route](/tracking/sdk/#404-pages) instead.

## TypeScript

The **TypeScript** tab on the tracking code card has a `beacon.d.ts` with types for
`window.beacon`. Copy it into your project for autocomplete.

## Renamed script or event path

If an ad blocker starts listing your script or event path, a superadmin can rename them in
[Settings → Tracking](/admin/instance-settings/#tracking). Update the snippet on your sites
afterwards.
