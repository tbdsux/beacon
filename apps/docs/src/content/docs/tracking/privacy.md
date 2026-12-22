---
title: Privacy
description: How Beacon counts visitors without cookies, and what it stores.
---

Beacon never sets cookies and never writes to localStorage, except for the opt-out flag
described [below](#excluding-your-own-visits).

## How visitors are counted

For each event, ingest hashes the visitor's IP address and user agent with a secret salt to
get a visitor ID. The salt rotates, so the same person gets a new ID in the next period:

- **Monthly** (default): unique visitors are counted per month.
- **Daily**: stricter. A visitor who returns the next day counts again.

A superadmin picks the rotation in
[Settings → Privacy & retention](/admin/instance-settings/#privacy--retention). The salts are
derived from `INGEST_SECRET`.

## What is stored

| Stored                                                    | Never stored                         |
| :-------------------------------------------------------- | :----------------------------------- |
| The hashed visitor ID                                     | The IP address                       |
| Page URL, title and referrer                              | The user agent string                |
| Browser, OS and device type, parsed from the user agent   | Cookies or any other browser storage |
| Country, region and city, when a GeoIP database is set up |                                      |
| Screen size and language                                  |                                      |
| Custom event names and properties you send                |                                      |
| With Web Vitals on, the element behind each score         | Its text, or what a visitor typed    |
| How long a page was in use, and how far it was scrolled   |                                      |
| The id, name or action path of a submitted form, if on    | What was typed into a form           |
| [JavaScript errors](/dashboard/errors/), if on            | Query strings in an error's URLs     |

[Imports](/dashboard/imports/) and [Search Console](/dashboard/search-console/) add daily totals
per page, country, query and so on. They hold no visitor IDs and are kept apart from events.

`identify()` attaches your own user id to events. It's opt-in, meant for your signed-in users,
and kept in memory only in the browser. Beacon uses it to count how many of those users come back
([Retention](/dashboard/retention/)) and never shows the ids in the dashboard.

With [Web Vitals](/dashboard/web-vitals/#behind-the-slow-scores) on, the tracker describes the
element behind a score by its tag, ids, classes and position, or by its `data-beacon-label`. For an
image it also sends the URL, without the query string. Don't put personal data in those attributes.
Share links never show elements.

JavaScript errors are stored without a visitor ID, only with a random number for the page load, so
they can't be traced to a visitor or linked to other visits. The message and stack trace are kept
as your code wrote them, apart from the query strings and fragments of URLs. If your code puts
personal data in error messages, it's stored too.

## What is dropped

Ingest drops events before they're stored when:

- they come from a bot,
- the page's host isn't one of the website's allowed hostnames,
- the visitor's IP or the page's path is excluded in the website's settings,
- the website excludes datacenter traffic and the visitor's IP belongs to a cloud provider,
- the website respects Do Not Track and the browser sends `DNT: 1` or `Sec-GPC: 1`,
- the event type is turned off for the website, or the website is paused.

All of these are set per website on its [Settings tab](/dashboard/website-settings/).

## Retention

Raw events and JavaScript errors can be deleted after a number of days, set in
[Settings → Privacy & retention](/admin/instance-settings/#privacy--retention). The worker
enforces it every night, for imported and Search Console days too. Deleting a website deletes its
analytics too.

## Excluding your own visits

Open your site once with `#beacon-ignore=true` at the end of the URL. That browser stops sending
events until you open it with `#beacon-ignore=false`. This flag is the only thing Beacon ever
writes to the browser's storage.
