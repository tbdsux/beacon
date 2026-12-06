---
title: Funnels
description: Measure how many visitors complete a sequence of pages and events.
---

A funnel shows how many visitors get through a sequence of steps, and where the rest drop off.

![The Funnels tab with a Signup flow funnel: home page, then /pricing, then the signup_clicked event, each with a bar, a count and the drop-off.](../../../assets/screenshots/funnels.png)

Each step shows the number of visitors who reached it, the share of those who started the
funnel, and the drop from the step before.

## Creating a funnel

Website admins click **New funnel** on the **Funnels** tab.

![The New funnel dialog with a name, a time window and two steps.](../../../assets/screenshots/funnel-dialog.png)

- **Name:** what the funnel measures, such as "Signup flow".
- **Steps must complete within:** how long a visitor has from the first step to the last.
- **Steps:** in order. Each is either a **Visited page**, given as an exact path (`/pricing`) or
  a prefix ending in `*` (`/blog/*`), or a **Custom event**, given by its name.

Use **Add step** for more steps. Funnels respect the date range and the filters, so you can
compare, for example, how visitors from different referrers convert.

Edit or delete a funnel with the buttons on its card.
