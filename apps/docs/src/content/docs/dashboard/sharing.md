---
title: Sharing
description: Publish a read-only dashboard and a pageview badge.
---

You can share a website's analytics with people who have no Beacon account, for example on a
public stats page for an open-source project.

## Share link

On the website's **Settings** tab, in **Public dashboard & badge**, turn on **Enable share
link** and click **Save sharing**. Beacon shows the link to copy.

Anyone with the link sees a read-only dashboard: the headline numbers, the chart, the breakdowns,
and Web Vitals if the website collects them. Visitors can change the date range and filter, but
see nothing else: no settings, events, goals, revenue, funnels or live view, and no page engagement,
404 pages, form submits or JavaScript errors. They can't filter by event properties, and each address can load
about 240 charts and tables a minute. Web Vitals on a share link leave out deploys and the elements
behind slow scores. The chart does show the titles of annotations, so keep private details in their
descriptions.

![A public share page for Acme Store with headline numbers, the traffic chart and breakdowns, and no sidebar.](../../../assets/screenshots/share.png)

Turn on **Require a password** to ask for one before the dashboard opens. Turn the link off to
stop sharing; the old link stops working at once.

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
