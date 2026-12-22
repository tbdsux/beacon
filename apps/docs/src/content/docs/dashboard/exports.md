---
title: Exports
description: Download a website's raw events as CSV or JSON.
---

Click **Export** at the top of a website's dashboard to download every event in the selected
date range.

![The Export raw events dialog with CSV and JSON (NDJSON) buttons.](../../../assets/screenshots/export.png)

Pick **CSV** or **JSON (NDJSON)**, one JSON object per line. The worker builds the file in the
background; when it's ready, a **Download** button appears in the dialog.

Time and scroll depth reports, web vitals and JavaScript errors aren't part of the export.

Files are kept for 24 hours, then deleted.

For headline numbers in your own tools, the [stats API](/reference/http-api/#get-stats) is
simpler than an export.
