# @beacon/db-clickhouse

The ClickHouse client, the analytics queries the dashboard and worker use, and the ClickHouse
migration runner.

```ts
import { createClickhouse, getOverview } from "@beacon/db-clickhouse";

const clickhouse = createClickhouse({ url, username, password });
```

## Tables

All tables are in the `analytics` database.

| Table            | What it holds                                                                                                                     |
| :--------------- | :-------------------------------------------------------------------------------------------------------------------------------- |
| `events`         | One row per event. `event_type`: 1 pageview, 2 custom event, 3 identify, 4 outbound click, 5 download.                            |
| `web_vitals`     | LCP, INP, CLS and TTFB samples.                                                                                                   |
| `hourly_stats`   | Hourly rollup for unfiltered KPIs and timeseries. Filtered queries, and timezones with a half-hour offset, read `events` instead. |
| `imported_stats` | Daily totals per breakdown value from GA4, Plausible or Umami, tagged with their import.                                          |
| `search_stats`   | Search Console clicks, impressions and position per day, for queries, pages and their pairs.                                      |

The [ingest service](../../services/ingest/README.md) writes `events` and `web_vitals`, and the
[worker](../../apps/worker/README.md) writes `imported_stats` and `search_stats`.

## Queries

`src/analytics.ts` holds the queries: overview, timeseries, breakdowns (`getMetric`), event
properties, live events and realtime, web vitals, website summaries and funnels. Their tests are
in `analytics.test.ts`.

`src/imported.ts` reads imported days and adds them to those results; `pickSpans` makes sure each
day is read from one import only. `src/search.ts` holds the Search Console queries.

## Migrations

Migrations are plain SQL files in
[`infra/clickhouse/migrations`](../../infra/clickhouse/migrations), applied in name order.
`migrateClickhouse` records each file's name and SHA-256 in `analytics._schema_migrations` and
fails if an applied file has changed, so add a new file instead of editing an old one.
Statements are split on a `;` at the end of a line.

ClickHouse has no locks of its own, so the [migrate runner](../../infra/README.md#migrate)
runs these while it holds the Postgres migration lock.
