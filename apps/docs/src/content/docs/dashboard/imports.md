---
title: Import history
description: Bring daily totals from Google Analytics 4, Plausible or Umami, and see how they join Beacon's own numbers.
---

Moving to Beacon doesn't have to start the chart at zero. An import copies daily totals from your
old tool, and the overview shows them for the days before Beacon's own first event.

Open the website's **Settings** tab. In **Import history**, click **Import data** and pick a
source. You need to be able to manage the website. The import runs in the background: the card
shows its progress, and you can leave the page.

## Google Analytics 4

A superadmin first [sets up Google](/admin/instance-settings/#google) for the instance. Then:

1. Click **Connect Google Analytics** and allow read-only access to Analytics.
2. Pick the property and click **Start import**.

Beacon reads every day the property has, up to yesterday, or up to the day before Beacon's own
first event. A long history can use up Google's quota for the property. The import then waits and
goes on by itself; the card says when.

Google Analytics counts some things differently:

- It has no bounces, so a session that wasn't "engaged" counts as one.
- It has no exit pages or browser versions.
- Its days are in the property's timezone, which may differ from the website's.
- It can hold back small numbers, or group rare values as "(other)". The import notes when it did.

## Plausible

1. In Plausible, open the site's settings, then **Imports & Exports**, and export the data.
2. Choose the zip as you got it and click **Start import**.

The file can be up to 200 MB; a proxy or CDN in front of Beacon has to allow that size too. Beacon
reads it in the background and then deletes it. If some rows can't be read, the import skips them
and lists the file and line of the first ones.

Plausible's export has no channels, page titles, languages or screen sizes. Regions, cities and
hostnames aren't imported.

## Umami

Umami's own data export has no dates Beacon could use, so Beacon reads its API instead. You need:

- **Umami address:** `https://cloud.umami.is`, or the address of your own Umami. It must be
  reachable from the internet over HTTPS; Beacon refuses private addresses.
- **Website ID:** in Umami, under **Settings → Websites → Edit**.
- **API key:** in Umami, under **Settings → API keys**. Self-hosted Umami has them since version 3.4.

Beacon asks for one day at a time, so years of history take a while. Umami Cloud limits how far
back the API reaches on its free plan. The API key is stored encrypted and deleted when the import
is done; if the import fails, it's kept for a week so that you can retry.

Regions, referrer URLs, browser and system versions, outbound links and downloads aren't imported.

## How imported data shows up

Imported days join the headline numbers, the chart and the breakdowns on the **Overview** tab. A
notice above them says which days are imported and from where, and its **Imported data** switch
takes them out.

- **Nothing counts twice.** Imported data stops the day before Beacon's own first event for the
  website. Where two imports cover the same day, the newer one counts.
- **Whole days only.** An imported day counts when the range covers all of it. A short range with
  imported days shows the chart by day, because they have no hours.
- **No filters.** Daily totals can't be filtered, so they're left out while a filter is on.
- **Dashboard only.** Share links, exports, the [stats API](/reference/http-api/), alerts,
  digests, funnels, the Events tab and the live view never include imported data.

### Unique visitors

The old tool knows how many people came each day, but not which of them came back on another day.
Beacon can only add the days up, so someone who visited on three imported days counts three times.
The real number is lower, so the overview shows **≤** in front of unique visitors whenever the range
includes imported data. The same goes for the visitors in the breakdowns.

Compare visits and pageviews instead: those do add up.

## Retry and delete

A failed import says why and has a **Retry** button. It goes on where it stopped and never counts a
day twice. Uploaded files and API keys are kept for a week after a failure; retry before that.

The bin icon deletes an import with everything it brought in. Data Beacon collected itself isn't
touched. The [data retention setting](/admin/instance-settings/#privacy--retention) also applies
to imported days: with 365 days, older ones are deleted the next night.
