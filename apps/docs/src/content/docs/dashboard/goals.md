---
title: Goals
description: Count the visitors who do what matters, and see which pages and sources convert.
---

A goal is something you want visitors to do: send a custom event, such as `signup`, or reach a
page, such as `/thank-you`. The **Goals** tab shows how many of them do.

![The Goals tab with a purchase, a docs and a signup goal, each with conversions, completions, conversion rate and revenue.](../../../assets/screenshots/goals.png)

| Column              | Meaning                                                                                    |
| :------------------ | :----------------------------------------------------------------------------------------- |
| **Conversions**     | Unique visitors who completed the goal in the date range.                                  |
| **Completions**     | How many times it was completed. One visitor can complete a goal more than once.           |
| **Conversion rate** | Conversions out of all unique visitors in the range.                                       |
| **Revenue**         | For event goals, what those events [brought in](/dashboard/revenue/), listed per currency. |

Turn on **Compare to previous period** to compare each number with the period before.

Filters pick visitors: with **Referrer is `google.com`**, a goal counts the visitors who came
from Google at some point in the range, and the rate is out of those visitors. The goal's own
event doesn't need to match the filter.

## Creating a goal

Website admins click **New goal** and choose what completes it:

- **Sends a custom event:** the event's exact name. See [Events](/dashboard/events/) for how to
  send one.
- **Visits a page:** an exact path (`/thank-you`) or a prefix ending in `*` (`/docs/*`).

A goal reads the events you already have, so it also covers the time before you created it.
Editing one recounts everything the same way. Deleting one also deletes the
[alerts](/dashboard/alerts/) that watch it; your analytics data stays.

## Conversions by page and source

On the **Overview** tab, pick a goal under **Show conversions for**, or click the chart button on
a goal. Every breakdown then shows two more columns:

- **Conv.:** the row's visitors who completed the goal in the range.
- **Rate:** those visitors out of all of the row's visitors.

A visitor counts as converted in every row they appear in, whichever page or visit they
completed the goal on. So the `google.com` row shows how many visitors from Google signed up,
though the signup itself happened on another page.

The goal is kept in the URL, so a bookmark or a link sent to another user shows it too. Public
[share links](/dashboard/sharing/) never show goals.
