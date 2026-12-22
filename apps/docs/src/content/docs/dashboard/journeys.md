---
title: Journeys
description: See which pages people view before and after each page, and the paths visits take most.
---

The **Journeys** tab shows how visits move through your site.

## Before and after a page

Pick a page from the list to see:

- **Before:** the pages visits came from, and **Entered here** for visits that started on it.
- **After:** the pages visits went to next, and **Left here** for visits that ended on it.

Click a page on either side to move the view to it, and use your browser's Back button to step
back. The page is part of the URL, so you can share or bookmark the view with other users.

Without a choice, the tab opens on the most viewed page. The list holds the 100 most viewed pages.
To reach another one, filter by **Page**: the pages that match then come first.

Each number is a count of visits, and each percentage is the share of the visits that saw the
page. A visit that came back to the page counts once for every page next to it. Someone who goes
from `/blog` to a post, back to `/blog` and on to another post counts for both posts, so the
percentages can add up to more than 100%.

## Most common paths

The ten most common ways to start a visit, up to its first four pages. A path with fewer than four
pages is a whole visit. Visits that saw one page only have no path. Their share is given above the
list, and they still count in the total each percentage is a share of.

## What counts

- **Reloads** and repeats of the same page in a row count once.
- **Filters pick visits.** With **Page is `/pricing`**, you see every step of the visits that saw
  `/pricing`, not only that page. With **Event is `signup`**, you see the pages of the visits that
  sent it.
- **A visit is at most one clock hour.** Beacon keeps no cookie to recognize a longer visit, so someone who
  browses from 10:50 to 11:10 makes two visits: one leaves before 11:00 and one enters after it.
- **Long visits** are read up to their first 100 pageviews.

Journeys are for signed-in Beacon users. [Share links](/dashboard/sharing/) don't show them.
