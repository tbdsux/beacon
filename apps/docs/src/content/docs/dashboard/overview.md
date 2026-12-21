---
title: Overview
description: Read a website's traffic, compare periods, filter, and mark events on the chart.
---

Open a website from **Websites** or the sidebar. The **Overview** tab shows its traffic for the
chosen date range.

![A website's Overview tab with five headline numbers above a visitors and pageviews chart. A dashed line marks a "v2.3 deployed" annotation.](../../../assets/screenshots/overview.png)

## Headline numbers

| Number              | Meaning                                                                                        |
| :------------------ | :--------------------------------------------------------------------------------------------- |
| **Unique visitors** | Distinct visitor IDs in the range. See [Privacy](/tracking/privacy/#how-visitors-are-counted). |
| **Visits**          | Sessions. A visitor can make several visits.                                                   |
| **Pageviews**       | Pages viewed, including client-side navigations.                                               |
| **Bounce rate**     | The share of visits that viewed only one page.                                                 |
| **Visit duration**  | The average time between the first and last event of a visit.                                  |

The badge under each number compares it with the previous period of the same length.

## Date range and comparison

The range picker offers the last 24 hours, 7 days, 30 days, 90 days and 12 months, or a custom
range. Days start at midnight in the website's reporting timezone.

Turn on **Compare to previous period** to draw the previous period on the chart as well.

The range, comparison and filters live in the URL, so you can bookmark or share a view with
other users.

## Breakdowns

Below the chart, cards break the traffic down. Each card has tabs:

- **Pages:** most viewed pages, entry pages, exit pages, page titles and hostnames.
- **Sources:** referring domains and full referrer URLs (domain and path, such as
  `reddit.com/r/selfhosted/comments/…`).
- **Campaigns:** UTM source, medium, campaign, term and content.
- **Location:** countries, regions, cities and languages.
- **Browsers:** browsers and their versions.
- **Devices:** operating systems and their versions, device types and screen sizes.
- **Outbound links** and **Downloads**, when they're tracked.
- **Custom events.**

![Breakdown cards for pages, referrers, countries and browsers, each row with a bar sized by visitors.](../../../assets/screenshots/breakdowns.png)

## Filters

Click any row in a breakdown to filter the whole dashboard by it, for example only visitors who
came from `google.com`. On the **Events** tab, click a property value to filter by it.

To build a filter yourself, click **Filter**, pick what to filter by (a breakdown, or **Event
property** and its name), how to match and one or more values:

| Match                | Keeps events whose value…            |
| :------------------- | :----------------------------------- |
| **is**               | equals one of the values             |
| **is not**           | equals none of them                  |
| **contains**         | contains one of them, ignoring case  |
| **does not contain** | contains none of them, ignoring case |

Each filter appears as a chip next to the date range. Click it to change it, or its **×** to
remove it. Filters stack, and the Events, Funnels and Web Vitals tabs respect them too. Web Vitals
can only be filtered by page, browser, device and country.

Filters match single events: **Page is not `/pricing`** keeps every other pageview, so a visit
that also viewed `/pricing` still counts.

![The Overview filtered to google.com referrals with the previous period compared on the chart.](../../../assets/screenshots/overview-filtered.png)

## Annotations

Annotations mark moments such as deploys, launches or campaigns as dashed lines on the chart.
Click **Annotate** to add one with a title, an optional category and a time.

![The Add annotation dialog with title, category and time fields.](../../../assets/screenshots/annotate.png)

To add them automatically from CI, use the [annotations API](/reference/http-api/#add-an-annotation).
