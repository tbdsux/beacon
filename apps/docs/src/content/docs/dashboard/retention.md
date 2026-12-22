---
title: Retention
description: See how many of your signed-in users come back, by the day, week or month they were first seen.
---

The **Retention** tab shows whether the people who sign in to your site keep coming back.

## Only identified users count

Beacon gives anonymous visitors a new ID every day or month, so it can't tell whether one of them
returned. That is [on purpose](/tracking/privacy/#how-visitors-are-counted), and no setting changes
it. Retention covers only the users your site identifies with its own user id:

```js
// On every page load while someone is signed in
beacon.identify("user_123");
```

With the npm package, call `identify("user_123")` from `@tbdhdev/beacon-sdk`. Use an internal id,
not an email address or a name. Beacon stores the id with the events but never shows it in the
dashboard.

The id is kept in memory only. Every event after the call carries it until the next full page load,
so call `identify()` again on each one. Pageviews sent before the call stay anonymous.

Events you [send from your server](/tracking/server/) count too when they have a `distinctId`. Leave
it out of events the user didn't cause, such as a monthly renewal, or they will look active.

## Reading the table

Each row is a cohort: the users first seen in one day, week or month. **Users** is its size, and
each cell is the share of them that was active again that many periods later. Any pageview, custom
event, outbound click, download or `identify()` call counts as active.

For example, 40% under **Week 3** in the row **Sep 21 – 27** means that 40% of the users first seen
that week came back in the week of October 12.

- **Day, Week, Month** sets the length of a cohort. Beacon picks one that suits the date range until
  you choose. Weeks start on Monday, and all periods follow the website's reporting timezone.
- **Dashed cells** belong to a period that isn't over yet, so their numbers can still grow.
- **First seen** looks at everything Beacon has stored, not only the date range. Someone who first
  signed in last year is never a new user this week.
- The first cohort after you add `identify()` holds everyone who already had an account, because
  Beacon hadn't seen them before.

## Date range and filters

The **date range** picks which cohorts are listed. Each one is counted whole, even when the range
starts or ends in the middle of it, and later activity counts even when it falls after the range.
The table lists at most the latest 60 cohorts, and the page tells you when a long range has more.

**Filters** pick users by the visit in which they were first identified. **Channel is Organic
search** keeps the users whose first identified visit came from a search engine, and then counts
everything they did later, however they arrived. Matching any later visit instead would favor the
users who come back more often.

A user first seen through a server event has only the details that event carried. Pass the end user's
`ip` and `userAgent` to make it part of their visit.

## When older events are deleted

If your instance [deletes raw events](/admin/instance-settings/#privacy--retention) after a number of
days, a user whose earlier events are gone counts as new when they return. That makes the oldest
cohorts look larger than they were. The tab says so and marks the cohorts that are partly deleted.

Retention is for signed-in Beacon users. [Share links](/dashboard/sharing/) don't show it.
