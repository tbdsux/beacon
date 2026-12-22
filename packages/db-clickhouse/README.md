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
properties, live events and realtime, web vitals, website summaries and funnels. Two more files
build on its filters:

- `src/goals.ts`: conversions, completions and rate for a website's goals. `getMetric` takes a
  `goal` to add conversions to a breakdown.
- `src/revenue.ts`: revenue from custom events with `revenue` and `currency` properties, in total,
  per event name and per source or page. Sums are per currency, as Decimal.

The tests sit next to each file.

## Migrations

Migrations are plain SQL files in
[`infra/clickhouse/migrations`](../../infra/clickhouse/migrations), applied in name order.
`migrateClickhouse` records each file's name and SHA-256 in `analytics._schema_migrations` and
fails if an applied file has changed, so add a new file instead of editing an old one.
Statements are split on a `;` at the end of a line.

ClickHouse has no locks of its own, so the [migrate runner](../../infra/README.md#migrate)
runs these while it holds the Postgres migration lock.
