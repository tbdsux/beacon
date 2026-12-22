---
title: Sharing
description: Publish a read-only dashboard, embed it in a page, and add a pageview badge.
---

You can share a website's analytics with people who have no Beacon account, for example on a
public stats page for an open-source project.

## Share link

On the website's **Settings** tab, in **Public dashboard & badge**, turn on **Enable share
link** and click **Save sharing**. Beacon shows the link to copy.

Anyone with the link sees a read-only dashboard: the headline numbers, the chart, the breakdowns,
and Web Vitals if the website collects them. Visitors can change the date range and filter, but
see nothing else: no settings, segments, events, goals, revenue, funnels, journeys, retention, live
view, search keywords or imported data, and no page engagement, 404 pages, form submits or JavaScript errors. They can't
filter by event properties, and each address can load about 240 charts and tables a minute. Web
Vitals on a share link leave out deploys and the elements behind slow scores. The chart does show the
titles of annotations, so keep private details in their descriptions.

![A public share page for Acme Store with headline numbers, the traffic chart and breakdowns, and no sidebar.](../../../assets/screenshots/share.png)

Turn on **Require a password** to ask for one before the dashboard opens. Turn the link off to
stop sharing; the old link stops working at once.

## Embed it in a page

The settings card also shows code that puts the dashboard inside another page. Paste it where the
dashboard should appear:

```html
<iframe
  src="https://beacon.example.com/share/your-share-id?embed=true"
  title="Website analytics"
  loading="lazy"
  style="width: 100%; height: 900px; border: 0"
></iframe>
```

`embed=true` removes the header, the footer and the outer padding. Set the height you need; the
dashboard scrolls inside it. It follows each visitor's light or dark mode. To match a page that has
only one, add `&theme=light` or `&theme=dark` to the address.

Any site can show an embedded share link in a frame. Browsers refuse to frame every other Beacon
page, including the share link without `embed=true`, so nobody can trick you into clicking in a
hidden dashboard.

### Cookies and passwords

An open share link sets no cookie when embedded. A link with a password asks for it inside the
frame, then remembers it for 7 days with one cookie. That cookie works only for the dashboard on
the page's own site: a visitor who unlocks it on one site enters the password again on another.

Some browsers and privacy settings block every cookie from other sites. The dashboard still opens
there, but asks for the password each time the page loads.

### If the frame stays empty

- **The page uses HTTPS and Beacon doesn't.** Browsers refuse to load an `http://` frame inside an
  `https://` page. [Set up HTTPS](/getting-started/self-hosting/#https) for Beacon. If both use
  plain HTTP, embedding works, but a password is asked for on each page load unless both are on the
  same site.
- **The page has a Content Security Policy.** Add Beacon's address to its `frame-src`.
- **The `<iframe>` has a `sandbox` attribute.** It needs
  `allow-scripts allow-same-origin allow-forms`.
- **A proxy in front of Beacon sends its own framing headers.** See
  [Framing headers](/getting-started/self-hosting/#framing-headers).

## Badge

An open share (one without a password) also enables a badge with the website's all-time
pageviews:

```html
<img
  src="https://beacon.example.com/api/v1/badge/your-website-uuid.svg"
  alt="views"
/>
```

The settings card shows the exact snippet. For your own design, fetch
`/api/v1/badge/your-website-uuid.json` instead.
