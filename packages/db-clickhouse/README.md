# @beacon/db-clickhouse

The ClickHouse client, the analytics queries the dashboard and worker use, and the ClickHouse
migration runner.

```ts
import { createClickhouse, getOverview } from "@beacon/db-clickhouse";

const clickhouse = createClickhouse({ url, username, password });
```

## Tables

All tables are in the `analytics` database.

| Table            | What it holds                                                                                                                                    |
| :--------------- | :----------------------------------------------------------------------------------------------------------------------------------------------- |
| `events`         | One row per event. `event_type`: 1 pageview, 2 custom event, 3 identify, 4 outbound click, 5 download, 6 engagement, 7 not found, 8 form submit. |
| `js_errors`      | Uncaught JavaScript errors, with a random page-load id and no visitor or visit id.                                                               |
| `web_vitals`     | LCP, INP, CLS and TTFB samples, with the element behind each.                                                                                    |
| `hourly_stats`   | Hourly rollup for unfiltered KPIs and timeseries. Filtered queries, and timezones with a half-hour offset, read `events` instead.                |
| `imported_stats` | Daily totals per breakdown value from GA4, Plausible or Umami, tagged with their import.                                                         |
| `search_stats`   | Search Console clicks, impressions and position per day, for queries, pages and their pairs.                                                     |

The [ingest service](../../services/ingest/README.md) writes `events`, `web_vitals` and `js_errors`, and
the [worker](../../apps/worker/README.md) writes `imported_stats` and `search_stats`.

### Engagement rows

An `events` row of type 6 says how long a pageview was in use (`engaged_ms`) and how much more of the
page was seen (`scroll_depth`, in percentage points) since the pageview's last report, so sums are
safe. `engaged_views` is 1 on a pageview's first report: divide by its sum for averages per pageview.

They are not something a visitor did, and can arrive long after the visit. Every query that counts
events, visits or visitors without its own `event_type` condition must add `NOT_ENGAGEMENT` from
`src/analytics.ts`. `hourly_stats` leaves them out already.

## Queries

`src/analytics.ts` holds the queries: overview, timeseries, breakdowns (`getMetric`), event
properties, live events and realtime, web vitals, website summaries and funnels. More files build on
its filters:

- `src/vitals.ts` compares web vitals before and after a deploy, and finds the elements behind slow
  ones.
- `src/engagement.ts` holds time and scroll depth per page, and `src/errors.ts` JavaScript errors.
  Both are tested in `signals.test.ts`.
- `src/goals.ts`: conversions, completions and rate for a website's goals. `getMetric` takes a
  `goal` to add conversions to a breakdown.
- `src/revenue.ts`: revenue from custom events with `revenue` and `currency` properties, in total,
  per event name and per source or page. Sums are per currency, as Decimal.

The other tests sit next to each file.

`src/imported.ts` reads imported days and adds them to those results; `pickSpans` makes sure each
day is read from one import only. `src/search.ts` holds the Search Console queries.

`src/journeys.ts` holds the user journey queries. Filters pick visits, as in `getOverview`.
`getPageJourney` and `getTopPaths` order a visit's pageviews by `created_at` (then by path, so events
in the same millisecond keep one order), count repeats in a row once, and read at most
`MAX_PATH_PAGES` pageviews per visit.

| Query             | What it returns                                                                                  |
| :---------------- | :----------------------------------------------------------------------------------------------- |
| `getJourneyPages` | The pages to pick from: the most viewed ones, those a filter matches itself first.               |
| `getPageJourney`  | Visits per page seen right before and after one page, and how many entered or left there.        |
| `getTopPaths`     | The most common first pages of a visit, the number of visits, and how many of them saw one page. |

`src/retention.ts` holds `getRetention`: cohorts of `distinct_id` by the day, week (from Monday) or
month they were first seen in the site's timezone, and how many were active again in each later
period. It returns counts only, never an id. "First seen" reads all stored events of the website, so
its cost grows with the site's history and not with the range. Filters pick users by the visit they
were first identified in. `ACTIVITY` lists the event types that count, so a new one is ignored until
it is added there.

### Performance

These group by visit or by user, and spill to disk above 256 MB. Measured in Docker on a laptop
(18 cores) with 6.9 million events, 2.5 million visits, 2,000 pages and 119,000 identified users:

| Query                                             | Time        | Peak memory |
| :------------------------------------------------ | :---------- | :---------- |
| `getPageJourney`, 12 months, the most viewed page | about 1.2 s | 740 MB      |
| `getTopPaths`, 12 months                          | about 0.9 s | 560 MB      |
| `getRetention`, 12 months                         | about 50 ms | 180 MB      |
| `getRetention`, 12 months, one filter             | about 0.5 s | 290 MB      |

`getOverview` over the same range peaks at 730 MB. `getJourneyPages`, on a similar set of 7 million
events, takes about 0.1 s and 210 MB without a filter, and up to 1.6 s and 730 MB with a negated one.

### Testing against ClickHouse

`journeys.test.ts` and `retention.test.ts` also check their answers in a real ClickHouse when
`CLICKHOUSE_TEST_URL` is set, and skip that otherwise. They write events for random website ids and
delete them again, so point it at a migrated throwaway server:

```bash
CLICKHOUSE_TEST_URL=http://localhost:18123 pnpm --filter @beacon/db-clickhouse test
```

## Migrations

Migrations are plain SQL files in
[`infra/clickhouse/migrations`](../../infra/clickhouse/migrations), applied in name order.
`migrateClickhouse` records each file's name and SHA-256 in `analytics._schema_migrations` and
fails if an applied file has changed, so add a new file instead of editing an old one.
Statements are split on a `;` at the end of a line.

ClickHouse has no locks of its own, so the [migrate runner](../../infra/README.md#migrate)
runs these while it holds the Postgres migration lock.
