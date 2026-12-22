# infra

Everything that runs or operates the stack, apart from the apps themselves.

| Path             | What it holds                                                                                                  |
| :--------------- | :------------------------------------------------------------------------------------------------------------- |
| `migrate/`       | The one-shot migration runner. Compose runs it before the apps start.                                          |
| `clickhouse/`    | ClickHouse migrations, and `config.d/low-memory.xml`, which caps memory and turns off noisy system log tables. |
| `nginx/`         | Nginx templates for the production stack.                                                                      |
| `scripts/`       | Backup, restore, seed, example-site and datacenter-ranges scripts.                                             |
| `dev/Dockerfile` | Toolchain-only images for `docker-compose.dev.yml`: Node with pnpm, and Go with air.                           |

## migrate

`migrate/index.ts` applies the Postgres migrations from
[`packages/db-postgres`](../packages/db-postgres/README.md), then the ClickHouse migrations from
`clickhouse/migrations`, all under one Postgres advisory lock. Both compose files run it on
every `up`, and the apps start only after it succeeds.

To run it on the host against the databases in the repo root `.env`:

```bash
cd infra/migrate && node --env-file=../../.env --import tsx index.ts
```

## nginx

The production stack puts Nginx in front. It sends `INGEST_PREFIX` (default `/x`) to ingest
and everything else to the dashboard. The templates are rendered with environment variables
when the container starts.

| File                                           | What it does                                                                                                             |
| :--------------------------------------------- | :----------------------------------------------------------------------------------------------------------------------- |
| `templates/00-beacon-http.conf.template`       | Shared http-level config. Enable its trusted-proxy block when Beacon runs behind Cloudflare Tunnel or another TLS proxy. |
| `templates/default.conf.template`              | The plain HTTP server on port 80.                                                                                        |
| `templates/beacon-frame-options.conf.template` | Drops `X-Frame-Options` for the share page that other sites may embed.                                                   |
| `templates/beacon-locations.inc.template`      | Security headers and the proxy locations, shared by both servers.                                                        |
| `tls.conf.template`                            | HTTPS. The comment at its top explains how to turn it on.                                                                |

## scripts

Backup and restore work on the production stack (`docker-compose.yml`) and are run from
anywhere:

```bash
infra/scripts/backup.sh [output-dir]
```

This dumps Postgres, the ClickHouse analytics tables and Redis to `backups/<UTC timestamp>` by
default. Files are owner-only because they hold password hashes and encrypted secrets.

```bash
infra/scripts/restore.sh backups/<timestamp>
```

This replaces **all** data in the stack with the backup. It also works on fresh volumes.

The TypeScript scripts are for development. They connect to the dev stack's databases on
localhost unless `POSTGRES_URL` and the `CLICKHOUSE_*` variables are set.

```bash
pnpm --filter @beacon/scripts seed -- --days 30 --visitors 1500 [--website <uuid>]
```

This inserts synthetic traffic, web vitals and JavaScript errors straight into ClickHouse, backdated over the
given number of days. Without `--website` it uses the first website in Postgres.

```bash
pnpm --filter @beacon/scripts example-site
```

This registers the `localhost` website that the [example sites](../examples/README.md) report
to. Run it once, after finishing dashboard setup.

```bash
pnpm --filter @beacon/scripts datacenter-ranges
```

This downloads the cloud providers' published IP ranges and rewrites the
[list embedded in ingest](../services/ingest/README.md#datacenter-ranges). It needs no database.

`fake-sources` stands in for Google and Umami to try imports and Search Console; see the
[worker's README](../apps/worker/README.md#without-real-accounts).
