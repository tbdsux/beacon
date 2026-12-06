---
title: Web Vitals
description: Core Web Vitals from real visitors, overall and per page.
---

The **Web Vitals** tab shows how fast your pages are for real visitors.

![The Web Vitals tab with the 75th percentile of CLS, INP, LCP and TTFB, each with a bar split into good, needs improvement and poor.](../../../assets/screenshots/web-vitals.png)

Each card shows the 75th percentile (p75) of a metric: three quarters of page loads were at
least this fast. The bar shows the share of page loads that were good, needed improvement, or
were poor. The table below it gives the p75 of each metric per page.

| Metric                              | Good     | Poor     |
| :---------------------------------- | :------- | :------- |
| **Largest Contentful Paint** (LCP)  | ≤ 2.5 s  | > 4 s    |
| **Interaction to Next Paint** (INP) | ≤ 200 ms | > 500 ms |
| **Cumulative Layout Shift** (CLS)   | ≤ 0.1    | > 0.25   |
| **Time to First Byte** (TTFB)       | ≤ 800 ms | > 1.8 s  |

## Turning it on

Web Vitals are off by default. Turn on **Core Web Vitals** in the website's
[settings](/dashboard/website-settings/) and update the snippet, which then has
`data-web-vitals="true"`. With the SDK, pass `webVitals: true`.

Metrics are sent when the visitor hides the page, and again if CLS or INP get worse after they
come back. In a single-page app they belong to the page that loaded, not to the route open when
the tab was hidden.
