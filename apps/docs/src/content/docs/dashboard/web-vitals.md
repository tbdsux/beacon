---
title: Web Vitals
description: Core Web Vitals from real visitors, overall and per page, with the elements behind slow scores.
---

The **Web Vitals** tab shows how fast your pages are for real visitors.

![The Web Vitals tab with the 75th percentile of CLS, INP, LCP and TTFB, each with a bar split into good, needs improvement and poor.](../../../assets/screenshots/web-vitals.png)

Each card shows the 75th percentile (p75) of a metric: three quarters of page loads were at
least this fast. The bar shows the share of page loads that were good, needed improvement, or
were poor. The table at the bottom gives the p75 of each metric per page.

| Metric                              | Good     | Poor     |
| :---------------------------------- | :------- | :------- |
| **Largest Contentful Paint** (LCP)  | ≤ 2.5 s  | > 4 s    |
| **Interaction to Next Paint** (INP) | ≤ 200 ms | > 500 ms |
| **Cumulative Layout Shift** (CLS)   | ≤ 0.1    | > 0.25   |
| **Time to First Byte** (TTFB)       | ≤ 800 ms | > 1.8 s  |

## Behind the slow scores

**Behind the slow scores** lists the elements most often behind needs-improvement and poor scores,
per page, with their p75 and how many of their page loads were slow:

![The elements behind slow LCP scores, each with its image URL, page, p75 and number of slow page loads.](../../../assets/screenshots/web-vitals-causes.png)

| Metric  | The element is                                                      |
| :------ | :------------------------------------------------------------------ |
| **LCP** | the largest one on the page, with the URL if it's an image          |
| **INP** | the one that was clicked, tapped or typed into when the page lagged |
| **CLS** | the one that moved the most                                         |

An element is described by a short selector made of tags, ids, classes and position, such as
`main > section.hero > img.cover`. Ids and classes with a digit in them are left out, since they
are often generated. To name an element yourself, add `data-beacon-label` to it or to an element
around it:

```html
<button data-beacon-label="Apply coupon">Apply</button>
```

Beacon never reads an element's text or what a visitor typed. Page loads recorded by an older
version of the tracker script or SDK have no element.

## Turning it on

Web Vitals are off by default. Turn on **Core Web Vitals** in the website's
[settings](/dashboard/website-settings/) and update the snippet, which then has
`data-web-vitals="true"`. With the SDK, pass `webVitals: true`.

Metrics are sent when the visitor hides the page, and again if CLS or INP get worse after they
come back. In a single-page app they belong to the page that loaded, not to the route open when
the tab was hidden.
