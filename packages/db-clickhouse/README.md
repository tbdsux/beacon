# @beacon/db-clickhouse

The ClickHouse client, the analytics queries the dashboard and worker use, and the ClickHouse
migration runner.

```ts
import { createClickhouse, getOverview } from "@beacon/db-clickhouse";

const clickhouse = createClickhouse({ url, username, password });
```

## Tables

All tables are in the `analytics` database.

| Table          | What it holds                                                                                                                     |
| :------------- | :-------------------------------------------------------------------------------------------------------------------------------- |
| `events`       | One row per event. `event_type`: 1 pageview, 2 custom event, 3 identify, 4 outbound click, 5 download.                            |
| `web_vitals`   | LCP, INP, CLS and TTFB samples.                                                                                                   |
| `hourly_stats` | Hourly rollup for unfiltered KPIs and timeseries. Filtered queries, and timezones with a half-hour offset, read `events` instead. |

The [ingest service](../../services/ingest/README.md) writes `events` and `web_vitals`.

## Queries

`src/analytics.ts` holds the queries: overview, timeseries, breakdowns (`getMetric`), event
properties, live events and realtime, web vitals, website summaries and funnels. Their tests are
in `analytics.test.ts`.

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
