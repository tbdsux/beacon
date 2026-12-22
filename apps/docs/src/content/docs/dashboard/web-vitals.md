---
title: Web Vitals
description: Core Web Vitals from real visitors, before and after each deploy, with the elements behind slow scores.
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

## Before and after a deploy

**Before and after a deploy** says whether a deploy made your pages slower or faster, overall and
per page. Pick a deploy from the list; the newest one in the date range is shown first.

![The comparison for v2.4.0: LCP got worse, with each metric's p75 before and after the deploy above a table of pages, worst first.](../../../assets/screenshots/web-vitals-deploy.png)

A deploy is an [annotation](/dashboard/overview/#annotations) with the category `deploy`. Add one
per release, with the [GitHub Action](/reference/http-api/#from-github-actions), the
[HTTP API](/reference/http-api/#add-an-annotation) or the **Annotate** button.

- **The same time on both sides.** Up to 7 days before the deploy are compared with as many days
  after it. The comparison stops at the previous and the next deploy, so each deploy is judged on
  its own. For a recent deploy it covers the time since then, and keeps growing.
- **Pages that got worse come first.** Click a page to filter by it.
- **Not enough data** means one side has fewer than 30 page loads.
- **No clear change** means the p75 moved too little for visitors to notice, or that a difference
  like this often appears by chance. A change counts from 10% and 200 ms for LCP, 40 ms for INP,
  0.02 for CLS or 100 ms for TTFB.

To hear about it without looking, add a [Web Vitals alert](/dashboard/alerts/#web-vitals-alerts).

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
