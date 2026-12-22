---
title: Events
description: See your custom events and the values of their properties.
---

The **Events** tab lists the custom events your site sent in the date range, with how many
visitors sent each one and how many times it was sent.

![The Events tab with signup_clicked in the custom events table and its plan property values on the right.](../../../assets/screenshots/events.png)

Select an event to see its properties on the right: each property value and how often it
appeared. In the screenshot, `signup_clicked` was sent with a `plan` property of `team`, `free`
or `pro`. Click a value to filter the dashboard by it, for example only visits that sent
`plan` = `pro`. See [Filters](/dashboard/overview/#filters).

Send custom events with `track()`:

```js
beacon.track("signup_clicked", { plan: "pro" });
```

Or without JavaScript, with `data-beacon-event`. See [Script tag](/tracking/script/#custom-events)
and [JavaScript SDK](/tracking/sdk/#api).

To follow how many visitors send an event, make it a [goal](/dashboard/goals/). Two property names
are special: an event with `revenue` and `currency` counts as [revenue](/dashboard/revenue/).

Outbound link clicks, file downloads, 404 pages and form submits are tracked as their own event
types when turned on for the website. They appear in the **Outbound links**, **Downloads**,
**404 pages** and **Forms** breakdowns on the [Overview](/dashboard/overview/#breakdowns).
