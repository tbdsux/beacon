---
title: Errors
description: Uncaught JavaScript errors from real visitors, grouped by message and script.
---

The **Errors** tab lists the JavaScript errors your visitors ran into: errors nothing caught, and
promise rejections nothing handled.

Errors with the same message and script are one row, most frequent first, up to 100 rows:

| Column         | Meaning                                       |
| :------------- | :-------------------------------------------- |
| **Error**      | The message, and the script it came from.     |
| **Count**      | How often it was reported.                    |
| **Page loads** | How many page loads it happened in.           |
| **Last seen**  | The day it last happened in the chosen range. |

Click a row for the line and column, when it was first and last seen in the range, the 5 most
affected pages and browsers, and the latest stack trace.

The tab can be filtered by page, browser, browser version, operating system, device and country.

## Turning it on

Error tracking is off by default. Turn on **JavaScript errors** in the website's
[settings](/dashboard/website-settings/) and update the snippet, which then has
`data-errors="true"`. With the SDK, pass `errors: true`.

## What is sent

The message (up to 500 characters), the script's URL, the line and column, the stack trace (up to
2,000 characters) and the page. Query strings and fragments are removed from every URL in them. Beacon stores no visitor ID
with an error, so it counts page loads, not visitors. See [Privacy](/tracking/privacy/#what-is-stored).

Error messages can contain whatever your code puts in them, so keep personal data out of them.
Errors are only shown to signed-in users, never on [shared dashboards](/dashboard/sharing/), and are
deleted with the website and by the same
[retention setting](/admin/instance-settings/#privacy--retention) as events.

To keep a broken page from flooding Beacon, each page load sends an error once and at most 10
different ones. Errors thrown by browser extensions are skipped.

## Good to know

- **"Script error."** with no source comes from a script on another domain, which browsers hide the
  details of. Add `crossorigin="anonymous"` to its `<script>` tag and have its server send
  `Access-Control-Allow-Origin`.
- **Minified code** shows minified names and positions; Beacon doesn't read source maps.
- **Early errors** are missed: only errors thrown after Beacon has loaded are seen.
- **Caught errors** aren't sent. Errors that a React error boundary or your own `try`/`catch`
  handles never reach the browser's error event.
