---
title: Website settings
description: Get the tracking code, share the dashboard, and configure what a website collects.
---

A website's **Settings** tab is for its admins. It has two halves: **Install & share** and
**Configuration**.

![The Settings tab: the Tracking code card with the script tag, and the Public dashboard & badge card below it.](../../../assets/screenshots/website-settings.png)

## Tracking code

The tracking code card has five tabs:

- **Script:** the [script tag](/tracking/script/) to paste into your pages, the optional queue
  stub, and the link that [excludes your own visits](/tracking/privacy/#excluding-your-own-visits).
- **npm package:** the install command and the [SDK](/tracking/sdk/) setup for your framework,
  filled in with this website's id, event URL and tracking options.
- **Custom events:** examples of `beacon.track()` and `data-beacon-event`.
- **TypeScript:** `beacon.d.ts`, for autocomplete on `window.beacon`.
- **Server & CI:** SDK, `fetch` and `curl` examples for [server-side events](/tracking/server/) and
  deploy [annotations](/reference/http-api/#add-an-annotation).

## Public dashboard and badge

Turn on a read-only public link to the dashboard. See [Sharing](/dashboard/sharing/).

## Data from other tools

**Import history** brings daily totals from Google Analytics 4, Plausible or Umami. See
[Import history](/dashboard/imports/). **Google Search Console** connects the website to the
[Search](/dashboard/search-console/) tab.

## Configuration

| Setting                        | What it does                                                                                              |
| :----------------------------- | :-------------------------------------------------------------------------------------------------------- |
| **Name**, **Domain**           | How the website appears in Beacon. The domain is also the default allowed hostname.                       |
| **Reporting timezone**         | Where days start and end in reports, digests and the chart.                                               |
| **Outbound link clicks**       | Track clicks on links to other hosts.                                                                     |
| **File downloads**             | Track clicks on links to PDFs, ZIPs and other files.                                                      |
| **Core Web Vitals**            | Collect LCP, INP, CLS and TTFB. See [Web Vitals](/dashboard/web-vitals/).                                 |
| **404 pages**                  | Record visits to pages that don't exist. Safari needs [an extra call](/tracking/sdk/#404-pages).          |
| **Form submits**               | Record which form was submitted, never what was typed. See [Form submits](/tracking/sdk/#form-submits).   |
| **JavaScript errors**          | Collect uncaught errors with their stack traces. See [Errors](/dashboard/errors/).                        |
| **Respect Do Not Track / GPC** | Drop events from browsers that send `DNT: 1` or `Sec-GPC: 1`.                                             |
| **Exclude datacenter traffic** | Drop visits from cloud provider IPs. See [below](#datacenter-traffic).                                    |
| **Allowed hostnames**          | One per line; subdomains are included. Empty means the domain above. Events from other hosts are dropped. |
| **Excluded paths**             | Exact paths, or prefixes ending in `*` (`/admin/*`). Events on them are dropped.                          |
| **Excluded IPs**               | IPs or CIDR ranges (`10.0.0.0/8`). Checked in memory and never stored.                                    |
| **Collect data**               | Turn off to pause the website: it rejects new events but keeps its data.                                  |

Changing the tracking switches changes the snippet, so copy it again afterwards. Ingest picks up
every other change within seconds.

### Datacenter traffic

Most visits from a cloud provider's servers are bots that pretend to be a browser. **Exclude
datacenter traffic** drops events whose IP belongs to AWS, Google Cloud, Azure, Oracle Cloud,
DigitalOcean, Linode or Vultr. It's off by default, because it also drops people whose VPN or
remote desktop runs there.

- Networks that carry real visitors are kept: Cloudflare (with WARP), Fastly, Akamai's CDN and
  iCloud Private Relay.
- [Server-side events](/tracking/server/) sent with an API key are always kept. Events your site
  forwards with `proxyBeacon()` are checked by the visitor's IP, not your server's.
- The list of ranges is part of the ingest image, so it updates when you update Beacon. Ingest
  looks IPs up in memory and never asks another service.
- Behind a proxy, ingest needs the real client IP. If it only sees your proxy's IP and that is in
  a cloud, turning this on drops every visit. Check
  [`TRUSTED_PROXY_HEADER`](/reference/environment/) first.

## Deleting a website

**Delete** at the bottom of the tab removes the website and, in the background, all of its
analytics, imports and Search Console data. It can't be undone.

If the website was connected to Google, Beacon also gives up its access there. Google does this for
the whole Google account: other websites connected with the same account have to connect again.
