---
title: Alerts and digests
description: Get scheduled summaries and be told about traffic spikes, downtime, deploys that slow your pages and any metric that crosses a line.
---

**Alerts** in the sidebar lists every alert on the websites you can manage.

![The Alerts & digests page with a weekly digest and a paused traffic spike alert, each with its destination and when it was last sent.](../../../assets/screenshots/alerts.png)

## Types

| Type                                | Sent when                                                                                     |
| :---------------------------------- | :-------------------------------------------------------------------------------------------- |
| **Scheduled digest**                | Daily at 08:00 UTC, or weekly on Mondays at 08:00 UTC: a summary of the website's traffic.    |
| **Traffic spike**                   | Pageviews in the last hour exceed the multiplier times the hourly average of the past 7 days. |
| **No traffic (downtime)**           | The website has had no pageviews for the given number of hours.                               |
| **Web Vitals worse after a deploy** | LCP, INP, CLS or TTFB got clearly worse after a deploy.                                       |
| **Metric above or below a value**   | A metric you pick crosses your threshold. See [Metric alerts](#metric-alerts).                |

The worker checks for everything but digests every 15 minutes.

## Web Vitals alerts

This alert watches each deploy made after the alert was created. It uses the comparison on the
[Web Vitals tab](/dashboard/web-vitals/#before-and-after-a-deploy), so the website needs Core Web
Vitals turned on and an annotation with the category `deploy` for each release.

It looks at a deploy from one hour after it until its comparison ends: 7 days later, or at the
next deploy. It's sent at most once per deploy, as soon as a metric's p75 is worse by:

- at least 20%, and
- at least 200 ms for LCP, 40 ms for INP, 0.02 for CLS or 100 ms for TTFB,

with at least 100 page loads on each side of the deploy, and a difference too large to be chance.
The message names the deploy, the metrics and the pages that got worse the most, and links to the
comparison.

## Metric alerts

A metric alert watches one number, for example "signup conversion under 2% this week" or "LCP on
`/pricing` over 2.5 s".

- **Metric:**
  - visitors, pageviews, visits, bounce rate (%) or average visit duration (seconds)
  - completions or conversion rate (%) of a [goal](/dashboard/goals/)
  - [revenue](/dashboard/revenue/) in one currency
  - the 75th percentile of LCP, INP, TTFB (milliseconds) or CLS
- **Alert when it is** above or below the **Threshold**.
- **Measured over** the last hour, 6 hours, 24 hours, 7 days or 30 days, up to now.
- **Only traffic matching:** the same [filters](/dashboard/overview/#filters) as on the
  dashboard. Web Vitals can only be filtered by page, browser, device and country.

To keep alerts meaningful:

- **Small samples don't count.** Rates, averages and Web Vitals need at least 50 visitors, visits
  or page loads in the window. So do goal completions and revenue when alerting below.
- **Below waits for a full window.** A website that is new or was just resumed is checked once it
  has collected data for the whole window.
- **One alert per window.** After an alert, the rule stays quiet for the length of its window, and
  for at least 6 hours.

Deleting a goal also deletes the alerts that watch it.

## Creating an alert

Click **New alert**.

![The New alert dialog with website, type, frequency, delivery, webhook URL, payload format and an Active switch.](../../../assets/screenshots/alert-dialog.png)

Choose how it's delivered:

- **Email** to an address. This needs SMTP, set up by a superadmin in
  [Settings → Email](/admin/instance-settings/#email).
- **Webhook** to a URL, with the payload as **Generic JSON**, **Discord**, **Slack** or
  **Telegram** (put the `chat_id` in the URL).

Turn off **Active** to pause an alert without deleting it.

On the list, the paper-plane button sends a test right away, so you can check the destination.
