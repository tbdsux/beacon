---
title: Alerts and digests
description: Get scheduled summaries and be told about traffic spikes and downtime.
---

**Alerts** in the sidebar lists every alert on the websites you can manage.

![The Alerts & digests page with a weekly digest and a paused traffic spike alert, each with its destination and when it was last sent.](../../../assets/screenshots/alerts.png)

## Types

| Type                      | Sent when                                                                                     |
| :------------------------ | :-------------------------------------------------------------------------------------------- |
| **Scheduled digest**      | Daily at 08:00 UTC, or weekly on Mondays at 08:00 UTC: a summary of the website's traffic.    |
| **Traffic spike**         | Pageviews in the last hour exceed the multiplier times the hourly average of the past 7 days. |
| **No traffic (downtime)** | The website has had no pageviews for the given number of hours.                               |

The worker checks for spikes and downtime every 15 minutes.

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
