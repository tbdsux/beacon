# @beacon/dashboard

The Beacon web app: sign-in, analytics, website and user management, and the HTTP API. It is
built with TanStack Start (React 19, Vite) and uses oRPC for its own API. It reads analytics
from ClickHouse, keeps app data in Postgres, and adds jobs to the worker's Redis queues.

## Layout

| Path              | What it holds                                                                                                                         |
| :---------------- | :------------------------------------------------------------------------------------------------------------------------------------ |
| `src/routes`      | File-based routes: `/setup`, `/login`, `/invite`, `/share/$shareId`, the signed-in app under `_authed`, and `api/`.                   |
| `src/features`    | UI by feature: analytics, segments, goals, revenue, funnels, journeys, retention, alerts, exports, sharing, settings, websites, auth. |
| `src/components`  | Shared components. `ui/` holds the shadcn components, `form/` the form fields.                                                        |
| `src/server`      | Server-only code: env, auth, services, the oRPC routers in `routers/`, and the MCP server in `mcp/`.                                  |
| `src/lib/schemas` | Zod schemas shared by forms and routers.                                                                                              |

## HTTP endpoints

| Route                       | Auth                             | What it does                                                                      |
| :-------------------------- | :------------------------------- | :-------------------------------------------------------------------------------- |
| `/api/rpc/*`                | Session cookie, same-origin only | The oRPC API the UI calls.                                                        |
| `GET /api/v1/stats`         | API key with `read:stats`        | Overview stats for `websiteId`, `from` and `to` (default: the last 30 days).      |
| `POST /api/v1/annotations`  | API key with `write:annotations` | Adds an annotation, such as a deploy marker from CI.                              |
| `GET /api/v1/badge/:id.svg` | None                             | All-time pageviews badge (or `.json`). Only for websites with an open share link. |
| `GET /api/exports/:jobId`   | Session cookie                   | Downloads a finished CSV/JSON export.                                             |
| `POST /api/mcp`             | API key with `read:stats`        | MCP server for AI agents. Tools are in `src/server/mcp/tools`.                    |
| `GET /api/health`           | None                             | Health check used by Docker.                                                      |

API keys are sent as `Authorization: Bearer bcn_…` and are created in **Settings → API keys**.

## Environment

These are read from the repo root `.env`, which `vite.config.ts` loads in development.

| Variable                                                   | Default              | Notes                                                                                    |
| :--------------------------------------------------------- | :------------------- | :--------------------------------------------------------------------------------------- |
| `POSTGRES_URL`, `REDIS_URL`                                | required             |                                                                                          |
| `CLICKHOUSE_URL`, `CLICKHOUSE_USER`, `CLICKHOUSE_PASSWORD` | URL is required      |                                                                                          |
| `AUTH_SECRET`                                              | required             | At least 16 characters. Encrypts TOTP and SMTP secrets. The worker needs the same value. |
| `COOKIE_SECURE`                                            | `true`               | Set `false` only for plain HTTP.                                                         |
| `TRUST_PROXY`                                              | `false`              | Trust `X-Forwarded-For` and `X-Real-IP` from the proxy.                                  |
| `INGEST_PREFIX`                                            | `/x`                 | Used to build the tracking code.                                                         |
| `INGEST_INTERNAL_URL`                                      | `http://ingest:8080` | Where the System page reads ingest metrics.                                              |
| `EXPORTS_DIR`                                              | system temp dir      | Shared with the worker.                                                                  |

## Development

The usual way is the whole stack from the repo root, which serves the dashboard on :3000:

```bash
pnpm dev:docker
```

To run only the dashboard on the host, start the databases with `pnpm db:up`, apply
migrations as described in [infra/README.md](../../infra/README.md#migrate), then:

```bash
pnpm --filter @beacon/dashboard dev
```

```bash
pnpm --filter @beacon/dashboard test
```

Add shadcn components with the shadcn CLI. `components.json` is set up for this app.
