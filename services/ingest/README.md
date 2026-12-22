# ingest

The Go service that receives tracking events and writes them to ClickHouse. It also serves the
tracker script. Nginx sends it every request under `INGEST_PREFIX` (default `/x`).

## Endpoints

| Route                       | What it does                                                                          |
| :-------------------------- | :------------------------------------------------------------------------------------ |
| `GET <prefix>/<script>`     | The [tracker](../../packages/tracker/README.md) script (default `s.js`), with the event path filled in. |
| `POST <prefix>/<event>`     | Receives events (default `e`). `OPTIONS` answers CORS preflights.                     |
| `GET /healthz`              | Liveness.                                                                             |
| `GET /readyz`               | Readiness: the settings copy has loaded and ClickHouse answers.                       |
| `GET /metrics`              | Uptime, website count, and event, web-vitals and JavaScript-error writer stats as JSON. The dashboard's System page reads it. |

The script and event names are set in the dashboard under **Settings → Tracking**. Health and
metrics live outside the prefix, so Nginx never exposes them.

## How an event is handled

1. **Rate limit** per client IP. Events sent through a first-party proxy are limited per visitor,
   per IPv6 /48 and per API key instead.
2. **Check the website** against an in-memory copy of websites, API keys and routes. Postgres
   triggers send `NOTIFY ingest_config_changed` and ingest reloads the copy.
3. **Drop** requests from a host or origin the website doesn't allow. Also drop bots,
   Do Not Track (if the website respects it), excluded IPs and paths, datacenter IPs (if the
   website excludes them), and event types the website has turned off.
4. **Hash** the IP and user agent into a visitor ID with an HMAC salt that rotates daily or
   monthly (**Settings → Privacy**). The salt comes from `INGEST_SECRET`. Raw IPs and user
   agents are never stored.
5. **Enrich** with browser, OS and device from the user agent, and country, region and city from GeoIP if set.
6. **Queue and batch-write** to ClickHouse over the native protocol, every `BATCH_SIZE` rows
   or `FLUSH_INTERVAL_MS`. When the queue is full, new events get `503`.

Dropped events get the same `202` as stored ones.

Engagement reports (time and scroll depth) say how old their pageview is, and ingest dates them back
to it, so they get the pageview's visitor and visit ID even after a salt rotation. Reports older than
24 hours are dropped. JavaScript errors are stored in their own table without either ID.

Server events sent with an API key (`createBeaconServer` in `@tbdhdev/beacon-sdk/server`) skip the host,
bot, DNT and datacenter checks. Events from a first-party proxy (`proxyBeacon`) keep them: the proxy passes the
visitor's IP in a header, which is trusted only with a valid API key.

## Layout

| Package             | What it holds                                                    |
| :------------------ | :--------------------------------------------------------------- |
| `cmd/ingest`        | `main`: wiring, start-up and graceful shutdown.                  |
| `internal/config`   | Environment variables and their validation.                     |
| `internal/server`   | HTTP server, routes, rate limits and client IP.                  |
| `internal/handler`  | Decodes requests and serves the embedded tracker script.         |
| `internal/ingest`   | Validation, filtering and the event model.                       |
| `internal/privacy`  | Visitor and visit IDs from rotating salts.                       |
| `internal/enrich`   | User-agent parsing, GeoIP lookup and datacenter IP ranges.       |
| `internal/cache`    | The in-memory copy of Postgres settings, kept fresh by `LISTEN`. |
| `internal/clickhouse` | The batch writer.                                              |

## Environment

| Variable                                       | Default          | Notes                                                    |
| :--------------------------------------------- | :--------------- | :------------------------------------------------------- |
| `POSTGRES_URL`                                 | required         |                                                          |
| `INGEST_SECRET`                                | required         | At least 16 characters. Root of the visitor salts.       |
| `CLICKHOUSE_NATIVE_ADDR`                       | `localhost:9000` |                                                          |
| `CLICKHOUSE_USER`, `CLICKHOUSE_PASSWORD`       | `default`, empty |                                                          |
| `INGEST_ADDR`                                  | `:8080`          |                                                          |
| `INGEST_PREFIX`                                | `/x`             | Letters, digits and `. _ ~ -` path segments.             |
| `BATCH_SIZE`, `FLUSH_INTERVAL_MS`              | `1000`, `2000`   |                                                          |
| `QUEUE_CAPACITY`                               | `50000`          |                                                          |
| `GEOIP_DB_PATH`                                | empty            | MaxMind GeoLite2 or DB-IP Lite `.mmdb` file.             |
| `TRUSTED_PROXY_HEADER`                         | empty            | Header with the real client IP, e.g. `X-Real-IP`.        |
| `TRUSTED_PROXY_CIDRS`                          | loopback and private networks | Peers whose header is believed.             |
| `RATE_LIMIT_PER_SECOND`, `RATE_LIMIT_BURST`    | `20`, `60`       | Per client IP (IPv6 per /64), or per visitor and API key through a proxy (IPv6 per /56). |
| `RATE_LIMIT_PER_KEY`                           | `1000`           | Per API key through a proxy, with bursts of 3×. One IPv6 /48, and the visitors with no known IP, get a tenth each. |

## Datacenter ranges

`internal/enrich/datacenters.txt` lists the IPv4 and IPv6 ranges of AWS, Google Cloud, Azure, Oracle
Cloud, DigitalOcean, Linode and Vultr, without the networks that carry real visitors (CDNs, Cloudflare
WARP, iCloud Private Relay, remote desktops). It is embedded in the binary; ingest never downloads it.
Refresh it before a release, from the providers' published lists:

```bash
pnpm --filter @beacon/scripts datacenter-ranges
```

## Development

`pnpm dev:docker` from the repo root runs ingest with [air](https://github.com/air-verse/air),
which rebuilds it when Go files or the tracker bundle change.

The tracker is embedded in the binary from `internal/handler/assets/tracker.js`. Build it
before building or testing ingest:

```bash
pnpm --filter @beacon/tracker build
```

From the repo root, this builds the tracker and runs `golangci-lint` and `go test -race`:

```bash
pnpm check:go
```
