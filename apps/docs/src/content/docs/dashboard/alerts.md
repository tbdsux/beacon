---
title: Alerts and digests
description: Get scheduled summaries and be told about traffic spikes, downtime and deploys that slow your pages.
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

The worker checks for all but the digest every 15 minutes.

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
