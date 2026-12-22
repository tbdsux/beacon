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
| **Visit duration**  | The average time a visit's pages were visible and in use.                                      |

The badge under each number compares it with the previous period of the same length.

Visits recorded before Beacon measured [time in use](/tracking/sdk/#time-and-scroll-depth), or by an
older SDK, still count the time between their first and last event, which is 0 for a visit with one
page.

If you [imported history](/dashboard/imports/) from another tool, a notice says which days of the
range come from it. Unique visitors then show **≤**, because daily visitors can't be added up
exactly.

## Date range and comparison

The range picker offers the last 24 hours, 7 days, 30 days, 90 days and 12 months, or a custom
range. Days start at midnight in the website's reporting timezone.

Where that timezone is not a whole number of hours from UTC, such as in India, a visit can run past
midnight. It then counts on both days, each time with its full duration, entry page and channel.

Turn on **Compare to previous period** to draw the previous period on the chart as well. Hours and
days that are still to come stay empty on the chart.

The range, comparison and filters live in the URL, so you can bookmark or share a view with
other users.

## Breakdowns

Below the chart, cards break the traffic down. Each card has tabs:

- **Pages:** most viewed pages, entry pages, exit pages, page titles and hostnames.
- **Sources:** channels, referring domains and full referrer URLs (domain and path, such as
  `reddit.com/r/selfhosted/comments/…`).
- **Campaigns:** UTM source, medium, campaign, term and content.
- **Location:** countries, regions, cities and languages.
- **Browsers:** browsers and their versions.
- **Devices:** operating systems and their versions, device types and screen sizes.
- **Outbound links** and **Downloads**, when they're tracked.
- **404 pages** and **Forms:** pages that don't exist and forms that were submitted, by visitors,
  when they're tracked. Not on [shared dashboards](/dashboard/sharing/).
- **Custom events.**

![Breakdown cards for pages, referrers, countries and browsers, each row with a bar sized by visitors.](../../../assets/screenshots/breakdowns.png)

If the website has [goals](/dashboard/goals/), pick one under **Show conversions for** to see how
many of each row's visitors completed it.

### Page engagement

**Page engagement** lists the most viewed pages with the average time a pageview was in use and how
far down it was seen. A dash means no pageview of that page has reported yet: reports arrive when
visitors leave the page. See [how it's measured](/tracking/sdk/#time-and-scroll-depth).

### Channels

**Channels** groups visits by how they arrived, using the referrer and UTM tags of each visit's
first page, after Google Analytics' default channel group:

| Channel                                   | When                                                                                                               |
| :---------------------------------------- | :----------------------------------------------------------------------------------------------------------------- |
| **Paid search**                           | A Google or Microsoft Ads click ID (`gclid`, `gbraid`, `wbraid`, `msclkid`), or a paid medium from a search engine |
| **Paid social**, **Paid video**           | A paid medium (`cpc`, `ppc`, `paid…`, `retargeting`) from a social network or video site                           |
| **Display**                               | `utm_medium` is `display`, `banner`, `cpm`, `expandable` or `interstitial`                                         |
| **Paid other**                            | Any other paid medium                                                                                              |
| **Email**                                 | `utm_source` or `utm_medium` is `email` or `newsletter`, or a webmail referrer                                     |
| **Affiliates**                            | `utm_medium` is `affiliate`                                                                                        |
| **Organic social**, **video**, **search** | A referrer or `utm_source` from a known social network, video site or search engine                                |
| **Direct**                                | No referrer and no UTM source or medium                                                                            |
| **Referral**                              | Any other referrer                                                                                                 |
| **Other**                                 | UTM tags that match none of the above, with no referrer                                                            |

## Filters

Click any row in a breakdown to filter the whole dashboard by it, for example only visitors who
came from `google.com`. On the **Events** tab, click a property value to filter by it.

To build a filter yourself, click **Filter**, pick what to filter by (a breakdown, or **Event
property** and its name), how to match and one or more values:

| Match                | Keeps                                                             |
| :------------------- | :---------------------------------------------------------------- |
| **is**               | events whose value equals one of the values                       |
| **is not**           | visits where no event's value equals any of them                  |
| **contains**         | events whose value contains one of them, ignoring case            |
| **does not contain** | visits where no event's value contains any of them, ignoring case |

Each filter appears as a chip next to the date range. Click it to change it, or its **×** to
remove it. Filters stack, and the Events, Goals, Revenue, Funnels, Journeys, Retention and Web
Vitals tabs respect them too. Web Vitals can only be filtered by page, browser, device and country,
and [Retention](/dashboard/retention/#date-range-and-filters) applies filters to each user's first
visit. [Errors](/dashboard/errors/) can also be filtered by browser version and operating system.

**is** and **contains** match single events: **Page is `/pricing`** keeps the `/pricing`
pageviews, and the headline numbers count the visits that have one. **is not** and **does not
contain** drop whole visits: **Page is not `/pricing`** keeps only visits that never viewed
`/pricing`, and **plan is not `pro`** only visits that never sent `plan` = `pro`. A channel filter
also picks whole visits, by the channel they arrived through.

The **Entry**, **Exit** and **Channels** tabs describe the visits that the headline numbers count:
with **Page is `/pricing`**, **Entry** lists the pages where those visits started.

Only custom events have an event name and properties of their own. With an **Event** or **Event
property** filter, the breakdowns of pages, sources, campaigns, outbound links and downloads
therefore show everything from the visits that sent a matching event. The **Pageviews** number and
line still count matching events only, so they are 0. Clicking a row in **Outbound links** or
**Downloads** keeps only that link in its own list.

![The Overview filtered to google.com referrals with the previous period compared on the chart.](../../../assets/screenshots/overview-filtered.png)

### Segments

A segment is a set of filters saved under a name, so you can come back to it in two clicks. Each
website has its own.

- **Apply:** click **Segments** and pick one. Its filters replace the current ones; the date range
  stays. The button shows the segment's name while exactly its filters are applied.
- **Save:** set the filters you want, then choose **Save current filters** in the same menu.
- **Edit or delete:** choose **Manage segments**. You can rename a segment, or replace its filters
  with the current ones.

Everyone who can see the website can apply its segments. Only its admins can save, change and
delete them. [Shared dashboards](/dashboard/sharing/) don't show segments.

## Annotations

Annotations mark moments such as deploys, launches or campaigns as dashed lines on the chart.
Click **Annotate** to add one with a title, an optional category and a time.

![The Add annotation dialog with title, category and time fields.](../../../assets/screenshots/annotate.png)

An annotation with the category `deploy`, which is the default, also shows up on the Web Vitals tab,
with the [Web Vitals before and after it](/dashboard/web-vitals/#before-and-after-a-deploy).

To add them automatically from CI, use the [GitHub Action](/reference/http-api/#from-github-actions)
or the [annotations API](/reference/http-api/#add-an-annotation).
