# @beacon/worker

Runs Beacon's background jobs from the BullMQ queues defined in
[`@beacon/queue`](../../packages/queue/README.md). The dashboard adds jobs, and the worker
schedules its own recurring ones each time it starts.

## Jobs

| Queue           | Job                            | Started by             | What it does                                                                                |
| :-------------- | :----------------------------- | :--------------------- | :------------------------------------------------------------------------------------------ |
| `maintenance`   | `prune-expired-sessions`       | `SESSION_CLEANUP_CRON` | Deletes expired sign-in sessions and exports older than a day.                              |
| `maintenance`   | `enforce-clickhouse-retention` | `RETENTION_CRON`       | Deletes analytics older than the data retention setting, and data left by deleted websites. |
| `maintenance`   | `delete-website-analytics`     | Dashboard              | Deletes a website's ClickHouse data.                                                        |
| `exports`       | `export-website-report`        | Dashboard              | Writes a CSV/JSON export to `EXPORTS_DIR`.                                                  |
| `notifications` | `dispatch-digests`             | `DIGEST_CRON`          | Queues the email digests that are due.                                                      |
| `notifications` | `send-digest-email`            | `dispatch-digests`     | Sends one digest.                                                                           |
| `notifications` | `check-traffic-anomalies`      | `ANOMALY_CRON`         | Checks alert rules against recent traffic.                                                  |
| `notifications` | `check-vitals-regressions`     | `ANOMALY_CRON`         | Checks alert rules against web vitals before and after recent deploys.                      |
| `notifications` | `deliver-alert`                | the two checks above   | Sends an alert by email or webhook.                                                         |

All cron schedules run in UTC. Failed jobs are retried 5 times with exponential backoff.

Email needs SMTP set up in the dashboard under **Settings → Email**.

## Environment

These are read from the repo root `.env` in development.

| Variable                                                   | Default                         |
| :--------------------------------------------------------- | :------------------------------ |
| `POSTGRES_URL`, `REDIS_URL`                                | required                        |
| `CLICKHOUSE_URL`, `CLICKHOUSE_USER`, `CLICKHOUSE_PASSWORD` | URL is required                 |
| `AUTH_SECRET`                                              | required, same as the dashboard |
| `APP_URL`                                                  | `http://localhost:3000`         |
| `WORKER_CONCURRENCY`                                       | `5`                             |
| `SESSION_CLEANUP_CRON`                                     | `0 */6 * * *`                   |
| `RETENTION_CRON`                                           | `0 3 * * *`                     |
| `DIGEST_CRON`                                              | `0 8 * * *`                     |
| `ANOMALY_CRON`                                             | `*/15 * * * *`                  |
| `EXPORTS_DIR`                                              | system temp dir                 |

Changed cron values take effect on the next restart.

## Development

`pnpm dev:docker` from the repo root runs the worker with `tsx watch`. To run it on the host
instead:

```bash
pnpm --filter @beacon/worker dev
```

```bash
pnpm --filter @beacon/worker test
```

In Docker, the health check passes while the worker can reach Redis. On shutdown it finishes
in-flight jobs for up to 25 seconds, and any job still running is retried later.
