---
title: Search Console
description: See which Google searches lead to your site, with clicks, impressions, click-through rate and position.
---

Google no longer tells websites what people searched for, but Google Search Console knows. The
**Search** tab shows its queries and pages next to your traffic.

## Connect a website

A superadmin first [sets up Google](/admin/instance-settings/#google) for the instance, and the
site must be verified in [Search Console](https://search.google.com/search-console). Then, if you
can manage the website:

1. Open the **Search** tab, or **Google Search Console** on the **Settings** tab, and click
   **Connect Search Console**. Allow read-only access.
2. Pick the property and click **Use property**. A domain property covers every subdomain and
   both HTTP and HTTPS; a URL-prefix property covers only addresses that start with it.

Beacon then reads the history Google still has, up to 16 months. After that it reads new days once a
day, and the last ten days again, because Google still corrects them. **Read now** does it at once.

## Read the Search tab

| Column          | Meaning                                                               |
| :-------------- | :-------------------------------------------------------------------- |
| **Clicks**      | Clicks from Google's results to your site.                            |
| **Impressions** | How often your site was in the results.                               |
| **CTR**         | Clicks divided by impressions.                                        |
| **Position**    | The average rank in the results, weighted by impressions. 1 is first. |

Click a query to see its pages, or a page to see its queries. **Show all** goes back.

The tab follows the dashboard's date range but not its filters. It isn't part of share links.

## Why the numbers differ

- **Days are in Pacific time**, whatever the website's reporting timezone.
- **Days arrive late.** Google publishes them two to three days later, so the last days are
  missing.
- **Rare queries are withheld.** Google leaves out queries only a few people used, to protect
  their privacy. The totals include them, the list doesn't. The tab says how large that share is.
- **Clicks aren't visits.** One visit can have several clicks, and visitors who block the tracker
  still count in Google.

## Reconnect, change or remove

If access was revoked at Google or has expired, the tab says so and offers **Reconnect**. What was
read before stays, and the missing days are read afterwards.

**Disconnect Google** revokes Beacon's access at Google and deletes the stored token. Google does
this for the whole Google account: other websites connected with the same account have to connect
again.

Changing or removing the property deletes the keywords stored for it. Because Google keeps only 16
months, older days can't be read again.
