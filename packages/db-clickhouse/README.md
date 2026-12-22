# @beacon/db-clickhouse

The ClickHouse client, the analytics queries the dashboard and worker use, and the ClickHouse
migration runner.

```ts
import { createClickhouse, getOverview } from "@beacon/db-clickhouse";

const clickhouse = createClickhouse({ url, username, password });
```

## Tables

All tables are in the `analytics` database.

| Table          | What it holds                                                                                                                                    |
| :------------- | :----------------------------------------------------------------------------------------------------------------------------------------------- |
| `events`       | One row per event. `event_type`: 1 pageview, 2 custom event, 3 identify, 4 outbound click, 5 download, 6 engagement, 7 not found, 8 form submit. |
| `js_errors`    | Uncaught JavaScript errors, with a random page-load id and no visitor or visit id.                                                               |
| `web_vitals`   | LCP, INP, CLS and TTFB samples, with the element behind each.                                                                                    |
| `hourly_stats` | Hourly rollup for unfiltered KPIs and timeseries. Filtered queries, and timezones with a half-hour offset, read `events` instead.                |

The [ingest service](../../services/ingest/README.md) writes `events`, `web_vitals` and `js_errors`.

### Engagement rows

An `events` row of type 6 says how long a pageview was in use (`engaged_ms`) and how much more of the
page was seen (`scroll_depth`, in percentage points) since the pageview's last report, so sums are
safe. `engaged_views` is 1 on a pageview's first report: divide by its sum for averages per pageview.

They are not something a visitor did, and can arrive long after the visit. Every query that counts
events, visits or visitors without its own `event_type` condition must add `NOT_ENGAGEMENT` from
`src/analytics.ts`. `hourly_stats` leaves them out already.

## Queries

`src/analytics.ts` holds the queries: overview, timeseries, breakdowns (`getMetric`), event
properties, live events and realtime, web vitals, website summaries and funnels. `src/vitals.ts`
compares web vitals before and after a deploy, and finds the elements behind slow ones. Time and
scroll depth per page is in `src/engagement.ts` and JavaScript errors in `src/errors.ts`, both tested
in `signals.test.ts`. The other files each have a `.test.ts` file next to them.

## Migrations

Migrations are plain SQL files in
[`infra/clickhouse/migrations`](../../infra/clickhouse/migrations), applied in name order.
`migrateClickhouse` records each file's name and SHA-256 in `analytics._schema_migrations` and
fails if an applied file has changed, so add a new file instead of editing an old one.
Statements are split on a `;` at the end of a line.

ClickHouse has no locks of its own, so the [migrate runner](../../infra/README.md#migrate)
runs these while it holds the Postgres migration lock.
