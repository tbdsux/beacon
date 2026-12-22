![Beacon: self-hosted, privacy-friendly web analytics](.github/banner.svg)

Self-hosted, privacy-friendly web analytics. Beacon records pageviews, custom events, outbound
links, downloads and Core Web Vitals without cookies or localStorage. Data goes to your own
Postgres, ClickHouse and Redis.

The dashboard covers overview, breakdowns, events, live visitors, web vitals, goals, revenue,
funnels, user journeys, retention of signed-in users, annotations, alerts, email digests, imports
from Google Analytics 4, Plausible and Umami, Search Console keywords, CSV/JSON exports, public share
links, API keys, users with roles, and two-factor sign-in. It compares web vitals before and after
each deploy, which a [GitHub Action](actions/deploy/README.md) can mark for you.

## How it fits together

```
browser / server ──► nginx ──► /x/*  ingest (Go) ──► ClickHouse
                          └──► /*    dashboard (TanStack Start) ──► Postgres, ClickHouse, Redis
                                     worker (BullMQ) ◄── Redis: exports, imports, digests, alerts, retention
```

| Path                                                         | What it is                                                                                                              |
| :----------------------------------------------------------- | :---------------------------------------------------------------------------------------------------------------------- |
| [`apps/dashboard`](apps/dashboard/README.md)                 | Web UI and API (TanStack Start, oRPC). Also serves `/api/v1` stats and badges, and MCP for AI agents.                   |
| [`apps/worker`](apps/worker/README.md)                       | Background jobs: exports, imports, Search Console, digests, alerts, webhooks, cleanup, retention.                       |
| [`apps/docs`](apps/docs/README.md)                           | The user documentation site (Astro Starlight), with screenshots of the dashboard.                                       |
| [`services/ingest`](services/ingest/README.md)               | Go service that receives events, enriches them, and batch-writes them to ClickHouse. It also serves the tracker script. |
| [`packages/sdk`](packages/sdk/README.md)                     | `@tbdhdev/beacon-sdk`: framework integrations and a server client.                                                      |
| [`packages/tracker`](packages/tracker/README.md)             | The zero-install `<script>` tracker, built into the ingest service.                                                     |
| [`packages/db-postgres`](packages/db-postgres/README.md)     | Drizzle schema, client and migrations.                                                                                  |
| [`packages/db-clickhouse`](packages/db-clickhouse/README.md) | ClickHouse client, analytics queries and migration runner.                                                              |
| [`packages/queue`](packages/queue/README.md)                 | BullMQ queues and job schemas.                                                                                          |
| [`packages/shared`](packages/shared/README.md)               | Constants, types and helpers used by more than one workspace.                                                           |
| [`infra`](infra/README.md)                                   | Migrate runner, ClickHouse migrations, Nginx templates, backup/restore and seed scripts.                                |
| [`examples`](examples/README.md)                             | One test site per framework.                                                                                            |

## Self-hosting

You need Docker with Compose.

1. Check out the latest release (tags are `vX.Y.Z`), copy the env file and set the secrets:
   `POSTGRES_PASSWORD`, `CLICKHOUSE_PASSWORD`, `REDIS_PASSWORD`, `AUTH_SECRET`, `INGEST_SECRET`
   and `APP_URL`. Each one is documented in [`.env.example`](.env.example).

   ```bash
   git checkout v0.1.0
   cp .env.example .env
   ```

2. Start the stack. Every `up` runs migrations first.

   ```bash
   docker compose up -d
   ```

3. Open `APP_URL` and finish setup to create the first admin. Then add a website and paste
   its tracking code, or install [`@tbdhdev/beacon-sdk`](packages/sdk/README.md).

**HTTPS:** follow the steps at the top of
[`infra/nginx/tls.conf.template`](infra/nginx/tls.conf.template).

**GeoIP (optional):** mount a MaxMind GeoLite2 or DB-IP Lite `.mmdb` file and set
`GEOIP_DB_PATH`. The ingest service in [`docker-compose.yml`](docker-compose.yml) shows how.

**Email:** a superadmin sets up SMTP in **Settings → Email**. Digests and alerts need it.

**Backups:**

```bash
infra/scripts/backup.sh
```

```bash
infra/scripts/restore.sh backups/<timestamp>
```

`restore.sh` replaces all data in the stack.

**Upgrading:** back up, `git checkout` the new tag, then `docker compose up -d --build`.

**Prebuilt images:** each release also publishes the dashboard, ingest, worker and migrate
images as `ghcr.io/tbdsux/beacon-<app>` (amd64), tagged `X.Y.Z`, `X.Y` and `latest`. The
Compose file still builds from source.

## Development

You need Node 24+, pnpm, Docker, and Go plus `golangci-lint` for the ingest service.

```bash
pnpm install
cp .env.example .env
```

To run the whole stack in Docker with hot reload, use the command below. It runs migrations,
serves the dashboard on :3000 and ingest on :8080, and exposes the databases on localhost for
host tools. After changing dependencies or adding a migration, run it again.

```bash
pnpm dev:docker
```

To fill a website with synthetic traffic:

```bash
pnpm --filter @beacon/scripts seed -- --days 30 --visitors 1500
```

To run the example sites against your local stack, see [examples/README.md](examples/README.md).

### Checks

```bash
pnpm check
```

This runs formatting, oxlint, typecheck, the tests, `golangci-lint` and `go test -race`. The
coding rules are in [CODING_GUIDELINES.md](CODING_GUIDELINES.md).

### Migrations

Postgres migrations are generated from the Drizzle schema. Don't edit them by hand.

```bash
pnpm --filter @beacon/db-postgres db:generate
```

### Releasing

- **App:** push a `vX.Y.Z` tag. [`release.yml`](.github/workflows/release.yml) builds the four
  images and pushes them to GHCR. The apps share one version because they share the schema.
- **SDK:** bump `version` in [`packages/sdk/package.json`](packages/sdk/package.json), tag
  `sdk-vX.Y.Z`, then publish (`prepack` builds `dist` first):

  ```bash
  pnpm --filter @tbdhdev/beacon-sdk publish --access public
  ```

## License

[MIT](LICENSE)
