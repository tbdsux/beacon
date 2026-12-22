---
title: Revenue
description: See what your visitors spend, and which channels, campaigns and pages it comes from.
---

Add `revenue` and `currency` to a custom event and it counts as revenue:

```js
beacon.track("purchase", { revenue: 49.9, currency: "EUR" });
```

The event can have any name and other properties. There's nothing to turn on.

| Property   | Value                                                                                                              |
| :--------- | :----------------------------------------------------------------------------------------------------------------- |
| `revenue`  | The amount as a plain number: `49.9`, not `"€49.90"` or `"1,299"`. Send a refund as a negative amount.             |
| `currency` | The three-letter [ISO 4217](https://www.iso.org/iso-4217-currency-codes.html) code, such as `EUR`, `USD` or `JPY`. |

An event without a currency, or with an amount that isn't a number, stays a normal event and
adds no revenue.

## The Revenue tab

![The Revenue tab with totals in EUR and USD above breakdowns by channel, campaign and page.](../../../assets/screenshots/revenue.png)

The top shows the total and the number of events in each currency. Amounts are never converted,
and different currencies are never added together. When there's more than one, pick which
currency the breakdowns below show:

- **Channels** and **Referrers:** where the visit came from.
- **UTM source, Medium, Campaign, Term** and **Content:** the tags the visit arrived with.
- **Pages:** the page the event was sent from. **Entry:** the page the visit started on.

Sources and entry pages come from the first page of the visit that spent the money. If someone
finds you through a newsletter and buys in a later, direct visit, the revenue counts as
**Direct**. **(none)** is revenue without that detail, such as a visit with no UTM tags.

Filters pick whole visits, and clicking a row filters by it. On the [Goals](/dashboard/goals/)
tab, goals completed by an event with revenue show their revenue too.

## Sending revenue from your server

A payment webhook is often the most reliable place to record a sale. Pass the buyer's `ip` and
`userAgent` along so the sale joins their visit and gets its source; without them it shows up
under **(none)**. See [Server-side events](/tracking/server/#sending-events-from-your-server).

Public [share links](/dashboard/sharing/) never show revenue.
