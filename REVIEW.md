# Beacon — Whole-Project Code, Security & Architecture Review

**Initial Review:** 2026-12-05  
**Remediation Re-Audit:** 2026-12-05 (verified line-by-line against current source + uncached `go test -count=1 -race ./internal/...`)  
**Scope:** Complete monorepo covering `services/ingest` (Go), `apps/dashboard` (TanStack Start / oRPC / React), `apps/worker` (BullMQ), `packages/{db-postgres,db-clickhouse,queue,shared,sdk,tracker}`, `infra/{clickhouse,nginx,migrate,scripts,dev}`, `docker-compose*.yml`, `examples/*`, and root tooling (`.oxlintrc.json`, `.oxfmtrc.json`, `package.json`, `CODING_GUIDELINES.md`).

---

## Executive Summary & Remediation Status

Substantial remediation work has landed across every workspace, including 3 new Postgres migrations (`0002`–`0004`), 11+ new test files, and fixes for the majority of Critical, High, Medium, and Low items.

- **Fully resolved end-to-end:** Client IP trust & bounded `/64` rate limiting (`C-2`), cross-admin takeover & self-edit guards (`H-2`), share-link capability proof & `isActive` enforcement (`H-3`), ingest `Origin` validation & `fetch(..., { keepalive: true, credentials: "omit" })` (`H-6`), revoked member API-key cleanup & `NOTIFY` triggers (`H-7`), Redis auth/maxmemory & per-container secret scoping (`H-9`), Go ingest shutdown drain, defer ordering, and Postgres timeouts (`H-10`–`H-12`), advisory-locked ClickHouse migrations (`H-14`), bounded/hardened exports (`H-15`), site-timezone analytics & UTC-hour rollup guards (`H-17`), Server SDK & Vue adapter fixes (`H-21`, `H-22`), plus `M-4`–`M-10`, `M-13`, `M-18`, `M-22`, and `M-23`.
- **Remaining work:** A focused set of partial fixes (most notably webhook `postWebhook` scheme/creds, ClickHouse `country` `FixedString(2)` filter crash, CSV leading-space/`\n` formula bypass, alert cooldown `enqueue`-before-claim ordering, missing Redis `.on("error")` listeners, nightly `ALTER TABLE DELETE`, `users.update` stale-read advisory-lock condition, `decryptSecret` key separation/length, and SDK adapter gaps) plus **3 regressions/bugs introduced by the fixes**.

### Status Scoreboard

| Severity         |  Total |                                                                           Fully Fixed |                                                        Partially Fixed | Not Fixed |
| :--------------- | -----: | ------------------------------------------------------------------------------------: | ---------------------------------------------------------------------: | --------: |
| **Critical**     |  **3** |                                                                             1 (`C-2`) |                                                       2 (`C-1`, `C-3`) |         0 |
| **High**         | **23** | 13 (`H-2`, `H-3`, `H-6`, `H-7`, `H-9`–`H-12`, `H-14`, `H-15`, `H-17`, `H-21`, `H-22`) | 10 (`H-1`, `H-4`, `H-5`, `H-8`, `H-13`, `H-16`, `H-18`–`H-20`, `H-23`) |         0 |
| **Medium**       | **23** |                                     11 (`M-4`–`M-10`, `M-13`, `M-18`, `M-22`, `M-23`) |         12 (`M-1`–`M-3`, `M-11`, `M-12`, `M-14`–`M-17`, `M-19`–`M-21`) |         0 |
| **Low (groups)** |  **5** |                                                                                     0 |                               5 (`Low 1`–`Low 5` — most bullets fixed) |         0 |

### Verification Status

- **Go unit & race tests (`services/ingest`):** `go vet ./...` and uncached `go test -count=1 -race ./internal/...` pass across all 8 internal packages (`cache`, `clickhouse`, `config`, `enrich`, `handler`, `ingest`, `privacy`, `server`). Embedded `services/ingest/internal/handler/assets/tracker.js` matches `packages/tracker/dist/tracker.js` (identical SHA-256). `cmd/ingest.TestHealthcheck` remains blocked only by the local sandbox disallowing loopback TCP dial (`127.0.0.1`).
- **Node/pnpm checks (`pnpm check`):** Could not execute `pnpm` from the sandboxed environment; all modified and unmodified TypeScript, SQL, Nginx, Docker, shell, and config files were audited directly line-by-line.

---

## Second Re-Validation Pass (2026-12-05)

Every remaining item below was re-checked against the source. Claims about runtime behaviour were reproduced where possible (ClickHouse 25.8 via `clickhouse local`, `nginx:stable-bookworm` with the real templates, `redis:7-bookworm`). `pnpm lint`, `pnpm typecheck`, `pnpm test`, `golangci-lint` and `go test -race` pass afterwards.

**Fixed in this pass**

| Item                | Fix                                                                                                                                                                                                                                                                                                                                          |
| :------------------ | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Regression 1 / H-4  | `totpCode` is `.trim().max(32)`; a 6-digit code typed with a space is read as TOTP; `totpEnable` claims its time step through `consumeSecondFactor`. Tests: `auth.test.ts`, `second-factor.test.ts`.                                                                                                                                         |
| Regression 2 / H-20 | LCP keeps the raw `startTime` and subtracts `activationStart` when reporting (reset on BFCache restore). Test fails on the old code.                                                                                                                                                                                                         |
| Regression 3 / M-19 | `tls.conf.template`: `map` drops `:443` and any bind address from `HTTPS_PORT`; Host-less HTTP/1.0 requests get `400` instead of plain-HTTP service. Verified with `HTTPS_PORT` = `443`, `127.0.0.1:443`, `8443`.                                                                                                                            |
| C-1                 | Worker runs `webhookUrlIssue` before sending (https only, no credentials, public IP literals), so `isBlockedAddress` and the `http:` path are gone. `isPublicIp` now rejects 6to4, Teredo, `2001:db8::/32`, `192.0.0.0/24`, TEST-NET-1/2/3 and `192.88.99.0/24`; trailing dots are all stripped. Mixed public+private DNS answer test added. |
| C-3 (2)             | `backup.sh` streams `redis-cli --rdb -`; no temp file in the container.                                                                                                                                                                                                                                                                      |
| H-5                 | `users.update` takes the superadmin lock whenever the new role is not superadmin.                                                                                                                                                                                                                                                            |
| H-8                 | `csvSafe` uses `match(col, '^[ \t\r\n]*[=+@-]\|^[\t\r\n]')` (checked in ClickHouse).                                                                                                                                                                                                                                                         |
| H-21 nit            | Server SDK sends the trimmed `apiKey` / `websiteId`.                                                                                                                                                                                                                                                                                         |
| H-23.5              | One RPC link interceptor reports an expired session for every call (queries, mutations and forms calling `client` directly), except `auth.login` / `share.unlock`, whose `UNAUTHORIZED` means a wrong password; it replaces the Query/Mutation cache handlers. Queries no longer retry 4xx `ORPCError`s. Test: `orpc-client.test.ts`.        |
| M-6 (`revoke-any`)  | Non-superadmins can only revoke global keys or keys for websites they can access, matching what `listAll` shows them. Tests added.                                                                                                                                                                                                           |
| M-2                 | `/api/exports/$jobId` attaches the refreshed session cookie to 404/410 answers too.                                                                                                                                                                                                                                                          |
| M-15 (init)         | `init()` swallows a malformed `endpoint` instead of throwing.                                                                                                                                                                                                                                                                                |
| M-22 nit            | Live panel shows `QueryError` instead of `0 visitors` on error.                                                                                                                                                                                                                                                                              |
| Low 5               | `CreateWebsiteDialog` resets its form on open/close.                                                                                                                                                                                                                                                                                         |

**Not confirmed (no change)**

- **H-18 `country` crash:** `FixedString(2) = {f:String}` with `'USA'` returns 0 rows on ClickHouse 25.8 (and 26.8); no error.
- **H-19 enqueue-before-claim / digest order:** deliberate at-least-once delivery; the deterministic `jobId` dedupes retries while completed jobs are kept (24 h). Claiming first would lose alerts on a crash between claim and enqueue.
- **H-20 `visibilitychange` on `window`:** the event bubbles from `document` to `window` (HTML spec).
- **H-13 missing Redis `error` listeners:** BullMQ catches unhandled `error` emits and ioredis prints them; no crash, only unstructured logs.
- **M-3 `login:email` on `totp_required`:** counting step 1 is required; resetting there would let a password holder guess TOTP codes without limit.
- **M-14 / M-10 / H-6 minors (Go), Low 3 `Math.round(screen.*)`, M-16 adapters, M-21 index pairing, Low 5 Next example:** behaviour is correct or by design (browsers only send http(s) origins; `screen.width` is an integer; injected Astro scripts are bundled modules; positional period comparison, where only custom ranges over 120 days can differ by one monthly bucket, with no better alignment to pick; `page()` reads the location the effect ran for).
- **Low 1 annotations chunked body:** the dashboard is only reachable through nginx (`client_max_body_size 1m`).

**Deferred (design or feature work, not bugs):** H-1 (`AUTH_SECRET` ≥ 32 would reject existing installs; HKDF `v2:` needs a ciphertext migration), native ClickHouse `BACKUP` (C-3.1), TTL/partition retention (H-16), sorting keys (M-17), CSP (M-19), webhook HMAC (M-20), M-1 badge/invalid-key throttling, M-11, M-12, `isSameOrigin` scheme, Sonner theme sync and `tw-animate-css` (new dependency), Low 2/Low 4 ops items.

---

## Regressions / Bugs Introduced During Remediation

1. **Pasted 64-bit backup codes with whitespace fail login validation (from `H-4`):** `apps/dashboard/src/lib/schemas/auth.ts:16` kept `totpCode: z.string().max(20)` without `.trim()`. New 64-bit backup codes are 19 chars (`xxxx-xxxx-xxxx-xxxx`), so pasting with leading/trailing spaces (≥21 chars) is rejected by Zod before `backupCodeHashes` strips whitespace.
2. **Prerendered LCP stays inflated (from `H-20`):** `packages/sdk/src/core.ts:416-422` computes `Math.max(entry.startTime - activation(), 0)` inside the `largest-contentful-paint` callback while `document.prerendering === true` (`activation()` is `0`). If the hero element paints during prerendering and no larger paint occurs after activation, `vitals.LCP` stays stuck at the prerender timestamp instead of subtracting `activationStart`.
3. **HTTP/1.0 empty `Host` bypasses HTTPS redirect & explicit `:443` port formatting (from `M-19`):** `infra/nginx/tls.conf.template:24-31` uses `server_name ~.;`, which does not match HTTP/1.0 requests lacking a `Host` header—those fall back to plain-HTTP `default.conf`. Also, `return 308 https://$host:${HTTPS_PORT}$request_uri;` always appends `:443` and breaks if `HTTPS_PORT` contains a bind address (e.g., `127.0.0.1:443`).

---

## Critical Findings

### C-1. Unrestricted SSRF via Alert Webhooks — **Partially Fixed**

- **Category:** Security (SSRF)
- **Locations:** `apps/worker/src/lib/webhook.ts:12-133`, `packages/shared/src/index.ts:58-124`, `apps/dashboard/src/lib/schemas/alerts.ts:13-28`, `apps/dashboard/src/server/routers/alerts/test-delivery.ts:27-50`
- **What was fixed:**
  - Dashboard save-time validation (`webhookUrlIssue`) enforces `https:`, rejects embedded credentials, single-label / `.local`/`.internal`/`.localhost`/`.lan`/`.home.arpa` hosts, and private IP literals; `alerts.testDelivery` adds per-user rate limiting (`10 / 900s`) and re-validates saved targets.
  - Worker `postWebhook` switched from `fetch` to `node:http`/`node:https` with a connect-time `publicLookup` (`dns.lookup(..., { all: true })` blocking any response containing a private/reserved IP), `agent: false`, `AbortSignal.timeout(15_000)`, and no redirect following (3xx throws `UnrecoverableError`).
- **Remaining gaps:**
  1. `apps/worker/src/lib/webhook.ts:85-87` still permits plaintext `http:` and does not reject `url.username || url.password` (allowing legacy DB rules or direct jobs to send plaintext HTTP or `Authorization: Basic`).
  2. `packages/shared/src/index.ts:58-85` (`isPublicIp`) does not reject `2002::/16` (6to4) on save (only worker's `isBlockedAddress` rejects it), and neither layer blocks Teredo (`2001::/32`) or RFC 6890 documentation/TEST-NET blocks (`2001:db8::/32`, `192.0.0.0/24`, `192.0.2.0/24`, `198.51.100.0/24`, `203.0.113.0/24`, `192.88.99.0/24`).
  3. Minor: `webhookUrlIssue` trims only a single trailing dot (`.replace(/\.$/, "")`), and `webhook.test.ts` doesn't yet test 3xx non-following, 4xx vs 408/429/5xx retry handling, or mixed public+private DNS responses.

### C-2. Client IP Spoofing Across Nginx / Dashboard / Ingest & Unbounded Ingest Rate-Limiter OOM DoS — **Fixed**

- **Category:** Security (IP Spoofing, Rate-Limit Bypass) / Availability (OOM DoS)
- **Locations:** `services/ingest/internal/handler/handler.go:197-233`, `services/ingest/internal/server/server.go:74-135`, `services/ingest/internal/config/config.go:16, 35, 102-124`, `infra/nginx/templates/{00-beacon-http.conf,beacon-locations.inc}.template`, `apps/dashboard/src/server/request.ts:9-38`, `apps/dashboard/src/server/routers/share/unlock.ts:18-46`
- **Verification:**
  - **Go `ingest`:** Added `TRUSTED_PROXY_CIDRS` (defaulting to loopback + RFC 1918 + `fc00::/7`), right-to-left proxy walking in `ClientIP` only when peer is trusted, IPv6 `/64` grouping, and `maxLimiterEntries = 100_000` cap with eviction in `ipLimiter`.
  - **Nginx:** Overwrites `X-Real-IP $remote_addr` and `X-Forwarded-For $remote_addr` on both locations, sets `X-Forwarded-Host $http_host`, removes single-IP tunnel `limit_req_zone`, and provides `set_real_ip_from` + `geo`/`map` for trusted upstream `X-Forwarded-Proto`.
  - **Dashboard:** Reads socket `request.ip` (via `srvx`) when `TRUST_PROXY=false`, reads `x-real-ip` or rightmost `x-forwarded-for` validated via `isIP()` when `TRUST_PROXY=true`, stopped trusting `x-forwarded-host` in `isSameOrigin()`, and added a per-`shareId` rate limit (`100` failed attempts / `900s`) in `share.unlock`.
- **Minor caveats (non-blocking):**
  - When `TRUST_PROXY=true`, `dashboard`'s `clientIp()` trusts `x-real-ip` ahead of `x-forwarded-for` without checking proxy CIDR (safe behind Beacon's Nginx, which sets both; spoofable only behind custom proxies that don't strip `X-Real-IP`).
  - Go's 1-minute sweep still iterates up to 100k map entries under a single `l.mu.Lock()`.

### C-3. Silent ClickHouse Data Loss & Broken Disaster Recovery in `backup.sh` / `restore.sh` — **Partially Fixed**

- **Category:** Data Integrity / Disaster Recovery / Shell Safety
- **Locations:** `infra/scripts/backup.sh:7-38`, `infra/scripts/restore.sh:7-73`
- **What was fixed:**
  - Replaced command-substitution byte capture with byte-counting `has_rows()` (`[ "$(gzip -dc "$1" | head -c 1 | wc -c)" -gt 0 ]`), fixing silent skipping of 10-column Native tables (`0x0a`) and `pipefail` exits.
  - `restore.sh` starts Postgres + ClickHouse, restores Postgres, and runs `docker compose run --rm migrate` _before_ `DETACH TABLE analytics.hourly_stats_mv`, fixing fresh-volume DR.
  - Added pre-flight `gzip -t` and `redis-check-rdb` validation before deleting any data; switched `backup.sh` `redis-cli` output to `>&2` and authenticated via `REDISCLI_AUTH`; removed `--password` CLI flags from `clickhouse-client`; added `umask 077`, atomic temp-dir staging, and relative path resolution before `cd`.
- **Remaining gaps:**
  1. `backup.sh:27-30` still dumps 3 tables individually via `SELECT * ... FORMAT Native` without backing up `analytics._schema_migrations`/DDL or using ClickHouse native `BACKUP DATABASE analytics`—dumps remain non-atomic across tables under live writes and fail Native column mismatches if a future migration alters/drops/retypes a column.
  2. Minor: `backup.sh:35` still creates `/tmp/beacon.rdb` inside the `redis` container (left behind on failure; `redis-cli --rdb -` avoids temp files).

---

## High Findings

### Security & Authentication

#### H-1. AES-256-GCM Auth-Tag Truncation & Missing Length / Key-Separation Hygiene — **Partially Fixed**

- **Location:** `packages/shared/src/server.ts:14-45`, `apps/dashboard/src/server/env.ts:9`
- **Fixed:** Enforces `raw.length < 28` check and passes `{ authTagLength: 16 }` to both `createCipheriv` and `createDecipheriv` (covered in `server.test.ts`).
- **Remaining:** No `authSecret.length >= 32` validation (`env.ts:9` still accepts `min(16)`), and TOTP secrets + SMTP passwords still share the same unsalted `SHA-256("totp:" + authSecret)` key with no `v2:` HKDF purpose separation or AAD.

#### H-2. Cross-Admin Account Takeover & Self Password-Check Bypass in `users.update` — **Fixed**

- **Locations:** `apps/dashboard/src/server/routers/users/_guard.ts:21-41`, `apps/dashboard/src/server/routers/users/update.ts:30-72`
- **Verification:** `assertCanEdit` blocks non-superadmins from editing `admin`/`superadmin` targets or changing a `viewer`'s email/password; self-updates block role, email, and password changes; password resets invalidate target sessions inside the transaction. Covered by `guard.test.ts`.

#### H-3. Passwordless Share Access Bypass, Inactive Website Bypass, & Signed-In Share Bug — **Fixed**

- **Locations:** `apps/dashboard/src/server/auth/{share.ts,website-access.ts}`, `apps/dashboard/src/server/routers/share/{get,unlock}.ts`, `apps/dashboard/src/routes/api/v1/badge.$websiteId.ts`, `apps/dashboard/src/server/routers/funnels/{list,evaluate}.ts`, `apps/dashboard/src/server/routers/analytics/{events,live-stream,realtime,web-vitals}.ts`
- **Verification:** `share.get` mints an HMAC-signed `HttpOnly` cookie bound to `website.id`, `publicShareId`, `publicSharePasswordHash`, and expiry so `websiteId` alone cannot unlock analytics; `website.isActive` is checked everywhere; `funnels.*` and `events`/`liveStream`/`realtime` require authenticated access; `webVitals` gates shared access on `website.trackWebVitals`; `requireAnalyticsAccess` falls back to share access for signed-in non-members. Covered by `share.test.ts`.

#### H-4. TOTP Replay, Backup-Code TOCTOU Race, & Weak Backup-Code Hashes — **Partially Fixed** _(minor regression)_

- **Locations:** `apps/dashboard/src/server/auth/{totp.ts,second-factor.ts}`, `apps/dashboard/src/lib/schemas/auth.ts:16`, `apps/dashboard/src/server/routers/auth/totp-enable.ts:33-39`
- **Fixed:** TOTP time step is atomically claimed in Redis (`SET totp:used:${userId}:${step} 1 EX 120 NX`), backup codes are consumed atomically via `array_remove(...) WHERE ... = ANY(backup_codes_hash) RETURNING id`, and new codes have 64-bit entropy (`randomBytes(8)`) hashed with keyed HMAC-SHA256 (retaining legacy SHA-256 read compatibility). Covered by `second-factor.test.ts`.
- **Remaining / Regression:**
  1. **Regression:** `lib/schemas/auth.ts:16` kept `totpCode: z.string().max(20)` without `.trim()`, rejecting 19-char 64-bit backup codes pasted with leading/trailing spaces.
  2. Minor: `second-factor.ts:12` matches `/^\d{6}$/.test(code.trim())` without stripping internal spaces (`"123 456"` falls through to backup codes); `totp-enable.ts:33-39` does not record its enrollment TOTP step in Redis.

#### H-5. Concurrent Superadmin Demotion/Deletion Race — **Partially Fixed**

- **Locations:** `apps/dashboard/src/server/routers/users/{_guard.ts,delete.ts,update.ts}`
- **Fixed:** Added `assertOtherSuperadminRemains` using `pg_advisory_xact_lock(7_302_453)` inside `delete.ts` and `update.ts`.
- **Remaining:** `users/update.ts:22-24, 56` reads `target.role` _outside_ the transaction and only acquires the lock if `target.role === "superadmin" && input.role !== "superadmin"`. A concurrent promotion of `target` followed by demotion of the other superadmin lets the stale `update` skip the lock and demote the sole remaining superadmin. Fix by running the lock/check whenever `input.role !== "superadmin"` (or re-reading `target.role` inside the lock).

#### H-6. Unauthenticated Cross-Site Analytics Injection & Cross-Origin `sendBeacon` CORS Failure — **Fixed**

- **Locations:** `services/ingest/internal/handler/handler.go:108, 113, 135, 191-193`, `services/ingest/internal/ingest/service.go:193, 279-287`, `packages/sdk/src/core.ts:150-161`
- **Verification:** Unauthenticated requests with a non-empty `Origin` must satisfy `site.AllowsHost(u.Hostname())` (rejecting `"null"` and foreign origins with `403`); SDK switched to `fetch(endpoint, { method: "POST", body, keepalive: true, credentials: "omit" })` (no preflight, sends real `Origin`, works cleanly with `Access-Control-Allow-Origin: *`).
- **Minor caveats:** `allowsOrigin` doesn't check `u.Scheme == "http" || u.Scheme == "https"`; Firefox < 133 / ESR 128 ignores `fetch`'s `keepalive` on unload; `sendBeacon` fallback (when `fetch` is absent) still conflicts with `ACAO: *`.

#### H-7. Revoked Website Members Retain `write:events` Access in Ingest + Missing `NOTIFY` Triggers — **Fixed**

- **Locations:** `services/ingest/internal/cache/store.go:126-140`, `packages/db-postgres/migrations/0003_ingest_notify_members_roles.sql`, `apps/dashboard/src/server/routers/users/set-website-role.ts:45-78`, `apps/dashboard/src/server/routers/api-keys/create.ts:17-32`
- **Verification:** `store.go:loadKeys` now verifies superadmin/owner/`admin`-member authorization on website-scoped keys; `0003_ingest_notify_members_roles.sql` adds `NOTIFY` triggers on `website_members` and `users(role)`; `setWebsiteRole` cleans up website-scoped keys in the same transaction; `apiKeys.create` blocks viewers from minting global write keys. Covered by `set-website-role.test.ts`.

#### H-8. CSV Formula Injection in Raw Event Exports — **Partially Fixed**

- **Location:** `apps/worker/src/queues/exports.worker.ts:12-14, 22-46`
- **Fixed:** `csvSafe` wraps 21 visitor-controlled string columns for CSV exports.
- **Remaining bypass:** `csvSafe` inspects only byte 1 (`substring(col, 1, 1) IN ('=', '+', '-', '@', '\t', '\r')`). It **omits `\n`** and is bypassed by leading spaces before formula triggers (e.g., `" =HYPERLINK(...)"`, `"\n=1+1"`), which LibreOffice Calc and other spreadsheet engines still evaluate. Match `^[\t\r\n]|^\s*[=+\-@]` instead.

#### H-9. Unauthenticated Redis & Over-Broad Secret Exposure Across Production Containers — **Fixed**

- **Locations:** `docker-compose.yml:5-25, 65-152`, `.env.example:7-9`
- **Verification:** Redis enforces `--requirepass ${REDIS_PASSWORD}`, `--maxmemory`, `REDISCLI_AUTH`, and `redis-cli ping | grep -q PONG` healthcheck (compatible with `backup.sh`/`restore.sh` and authenticated `REDIS_URL`); blanket `env_file: .env` removed and replaced with minimal per-service env scoping.

---

### Reliability, Concurrency & Infrastructure

#### H-10. Unbounded ClickHouse Drain on Shutdown in Go Ingest — **Fixed**

- **Locations:** `services/ingest/internal/clickhouse/writer.go:16, 100-185`, `services/ingest/cmd/ingest/main.go:91, 162-170`
- **Verification:** Bounded drain deadline (`8s` + `5s` HTTP shutdown < `15s` Docker `stop_grace_period`), context-aware backoff `select`, and immediate abort on drain expiry.

#### H-11. Defer Ordering Close-Under-Use Race & Unawaited `store.Run` Goroutines — **Fixed**

- **Locations:** `services/ingest/cmd/ingest/main.go:55-105, 154-173`, `services/ingest/internal/cache/store.go:175-199`
- **Verification:** Separate `storeCtx`/`writerCtx`, `sync.WaitGroup` tracking `events`, `vitals`, `store.Run`, `listen`, and `touchLoop`, and `defer stopBackground()` registered _after_ resource `Close()` defers so goroutines exit before any handle closes. _(Minor: `listenOnce` `defer conn.Close(context.WithoutCancel(ctx))` has no timeout on blackholed TCP.)_

#### H-12. Missing Postgres Query Timeouts in Ingest — **Fixed**

- **Location:** `services/ingest/internal/cache/store.go:22-23, 51-53, 265-268`
- **Verification:** `Store.Load` uses a `10s` timeout and `touchLoop` `Exec` uses a `5s` timeout. _(Minor: `listenOnce`'s `pgx.Connect` / `LISTEN` remains uncapped in its isolated goroutine.)_

#### H-13. Missing `"error"` Listeners on `pg.Pool`, `ioredis`, and BullMQ `Worker`s — **Partially Fixed**

- **Locations:** `packages/db-postgres/src/client.ts:10-19`, `packages/queue/src/connection.ts:4-6`, `apps/worker/src/index.ts:14, 32-41`, `apps/dashboard/src/server/services.ts:9-15`
- **Fixed:** `pg.Pool` now has timeouts (`connectionTimeoutMillis`, `idleTimeoutMillis`, `statement_timeout`) and `pool.on("error", ...)`; worker attaches `.on("error", ...)` to every `Queue` and `Worker`.
- **Remaining:** `createRedisConnection` (`connection.ts:4-6`), worker's `connection` (`apps/worker/src/index.ts:14`), and dashboard's `redis` and `queues` (`services.ts:9-15`) still attach **no `.on("error", ...)` listener**.

#### H-14. ClickHouse Migrations Run Without Distributed Locking — **Fixed**

- **Locations:** `packages/db-postgres/src/migrate.ts:12-29`, `packages/db-clickhouse/src/migrate.ts:21-23, 54-63`, `infra/migrate/index.ts:21-47`
- **Verification:** `migrateClickhouse` runs inside `migratePostgres`'s `pg_advisory_lock` via `whileLocked`; CRLF→LF checksum normalization implemented with backwards compatibility.

#### H-15. Unbounded Export Sorting/Disk Usage, Missing Timeouts, Leaked `.part` Files, & Unvalidated `job.id` — **Fixed**

- **Locations:** `apps/worker/src/queues/exports.worker.ts:9, 52-114`, `packages/queue/src/jobs/exports.ts:4-22`, `apps/worker/src/index.ts:20`, `packages/db-clickhouse/src/client.ts:23-33`, `apps/dashboard/src/server/routers/exports/create.ts:11-30`
- **Verification:** Enforces `from < to` + 400d cap + 10/hr user rate limit, `max_bytes_before_external_sort = 256 MiB`, `600s` `requestTimeout` + HTTP progress headers, 2 GiB stream cap, `/^[\w-]+$/` `job.id` check, and `.part` removal on catch.

#### H-16. Heavy Nightly ClickHouse `ALTER TABLE ... DELETE` Mutations & Incomplete Orphan Cleanup — **Partially Fixed**

- **Location:** `apps/worker/src/queues/maintenance.worker.ts:58-96`
- **Fixed:** Orphan discovery queries `UNION DISTINCT` across `events`, `web_vitals`, and `hourly_stats`, and uses dated `jobId: delete-website-${websiteId}-${today}`.
- **Remaining:** Nightly heavyweight `ALTER TABLE ... DELETE` mutations (`lines 58-71`) are unchanged (no native ClickHouse table `TTL` or partition drop + lightweight `DELETE FROM`).

---

### Analytics, Worker & SDK Correctness

#### H-17. Analytics Timezone & Rollup Bugs — **Fixed**

- **Locations:** `apps/dashboard/src/features/analytics/{analytics-filter-context.tsx,date-range.ts,date-range.test.ts,toolbar.tsx,timeseries-chart.tsx}`, `packages/db-clickhouse/src/analytics.ts:144-175, 199-203`
- **Verification:** `resolveRange` and `todayIn` now compute boundaries in `safeTimeZone(site.timezone)`; `useRollup` enforces exact UTC-hour alignment on `from` and `to` and scans `isWholeHourOffset` daily across the range (catching invalid IANA names); `TimeseriesChart` formats local bucket timestamps via `new Date(\`${t}Z\`)`with`timeZone: "UTC"`. Well-covered in `date-range.test.ts`and`analytics.test.ts`. *(Minor DST fall-back / skipped-hour edge cases remain in `date-range.ts`.)*

#### H-18. `getOverview` Distorts Bounce Rate & Avg Duration Under Filters; `country` Filter Crashes on >2 Bytes — **Partially Fixed**

- **Location:** `packages/db-clickhouse/src/analytics.ts:28, 51, 98-119`
- **Fixed:** `getOverview` now uses `WHERE ${w.range} GROUP BY visit_id HAVING countIf(${w.filter}) > 0` (preserving complete-visit `pv` and `duration`), and filter lookups guard with `Object.hasOwn`.
- **Remaining:** `FILTER_COLUMNS.country` (`line 28`) is **still** `"country"` (`FixedString(2)`) rather than `"toStringCutToZero(country)"`, so any `country` filter >2 bytes (e.g., `"USA"`) still throws ClickHouse HTTP 500.

#### H-19. Alert Evaluation Logic, Cooldown Race Condition, Duplicate Delivery, & Paused-Site Alerts — **Partially Fixed**

- **Locations:** `apps/worker/src/queues/notifications.worker.ts:55-291`, `packages/queue/src/jobs/notifications.ts:12`, `apps/dashboard/src/lib/schemas/alerts.ts:34-43`
- **Fixed:** 169h+ scan window, integer `1..720` zero-traffic threshold + `Math.max(1, Math.round)` clamp, young/resumed-site `historySeconds` denominator + Redis pause tracking, paused-website & inactive-rule filtering, and 200-char title clipping.
- **Remaining:**
  1. `notifications.worker.ts:263-288` calls `await enqueue(...)` **before** executing the conditional SQL `UPDATE alert_rules ... RETURNING id`, so `claimed.length` does not gate enqueueing; a transient DB error after enqueue or post-eviction race still permits duplicate alerts. Move `UPDATE ... RETURNING` _before_ `enqueue` and skip enqueueing when `claimed.length === 0`.
  2. `sendDigest` (`lines 132-141`) still updates `lastTriggeredAt` after `deliver()`.

#### H-20. Core Web Vitals Bugs — **Partially Fixed** _(minor regression)_

- **Location:** `packages/sdk/src/core.ts:272-280, 400-422, 480-505, 531-532`
- **Fixed:** TTFB guards `responseStart > 0 && responseStart <= performance.now()` and subtracts `activationStart` (waiting for `prerenderingchange`), `pagehide` listener added, and BFCache `pageshow` (`event.persisted`) resets `load`, `vitals`, `sent`, and `windowValue`.
- **Remaining:**
  1. Prerendered LCP bug noted in **Regressions #2** (`core.ts:419`).
  2. `visibilitychange` (`core.ts:531`) is still attached to `window` instead of `document`.

#### H-21. Server SDK Reliability & Integrity Bugs — **Fixed**

- **Location:** `packages/sdk/src/server.ts:15, 53-98`
- **Verification:** Added `timeoutMs` (default `5000`) via `AbortSignal.timeout()`, unconditional `response.body?.cancel()`, explicit `context` property picking (no overwrite), and trimmed `apiKey`/`websiteId` validation. _(Minor nit: lines 73/78 still send raw untrimmed `config.apiKey`/`websiteId`.)_

#### H-22. Vue Adapter SSR Execution & Unhandled `router.isReady()` Rejections — **Fixed**

- **Location:** `packages/sdk/src/vue.ts:21-23, 39-48`
- **Verification:** Added `typeof window === "undefined"` guard, `if (!failure)` check, `app.onUnmount(router.afterEach(...))` cleanup, and `.then(record, () => undefined)` rejection handler.

---

### Dashboard Frontend Blockers

#### H-23. High-Impact Dashboard UI, Form, Routing & Auth-Cache Bugs — **Partially Fixed (7/8 Fixed)**

1. **ListField + `websiteInputSchema` silent block:** **Fixed** (`list-field.tsx:32-52`, `lib/schemas/websites.ts:31-64`, `websites.test.ts`).
2. **Unkeyed `WebsiteSettingsPanel` & `SharingCard`:** **Fixed** (`routes/_authed/websites/$websiteId.tsx:147, 150` keyed by `site.id`).
3. **Unvalidated `from`/`to` URL params & root error boundary:** **Fixed** (`search-schema.ts:11-12`, `date-range.ts:149-162`, `toolbar.tsx:70, 84-85`, `router.tsx:35-43`).
4. **Undefined `--warning` CSS variable:** **Fixed** (`styles.css:27, 66, 112`).
5. **Cross-user cache leakage & global `UNAUTHORIZED` handler:** **Partially Fixed** — `login.tsx` and `setup.tsx` now call `queryClient.clear()`, and `router.tsx:10-21` handles `UNAUTHORIZED` in `QueryCache`/`MutationCache`. **Remaining:** ~13 `useAppForm` forms invoke `client.*` directly (bypassing `MutationCache`), and `router.tsx` still retries `UNAUTHORIZED` queries (`retry: 1`) and fires duplicate `clear(); invalidate();` calls on concurrent 401s without deduplication.
6. **`inputMode="numeric"` & Back button on 2FA:** **Fixed** (`routes/login.tsx:88-115`).
7. **`CreateApiKeyDialog` scopes errors & reset:** **Fixed** (`create-api-key-dialog.tsx:47-81, 132-169`).
8. **`UserDialog` & `FunnelDialog` reset / password retention:** **Fixed** (`user-dialog.tsx:68, 87-91`, `funnel-dialog.tsx:81-85`).

---

## Medium Findings

| ID       | Summary                                                                                     | Status              | Verification Notes / Remaining Gaps                                                                                                                                                                                                                                                                                                                                                                                                                           |
| :------- | :------------------------------------------------------------------------------------------ | :------------------ | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **M-1**  | Unbounded ranges & missing rate limits on `/api/v1/*`, `exports.create`, `annotations.list` | **Partially Fixed** | `boundedRange`, `LIMIT 500`, `exports.create` & API-key rate limits, and Redis badge ClickHouse caching fixed. **Remaining:** `/api/v1/badge/$websiteId` has no rate limit before Postgres lookup; invalid `/api/v1/*` keys hit Postgres unthrottled per IP.                                                                                                                                                                                                  |
| **M-2**  | Sliding session refresh drops `Set-Cookie`                                                  | **Partially Fixed** | Fixed in `auth-state.ts:27-29` and `/api/exports/$jobId` 200 path. **Remaining:** `routes/api/exports/$jobId.ts:35, 46, 55` early 404/410 returns still drop `auth.setCookie` after `resolveSession` already extended DB `expiresAt`.                                                                                                                                                                                                                         |
| **M-3**  | Non-atomic Redis rate-limit & login double-count                                            | **Partially Fixed** | Atomic Lua script fixed (`rate-limit.ts:4-26`) and `login:email` resets on full success. **Remaining:** `login.ts:17-37` still increments `login:email` upfront on step 1 (`totp_required`), double-counting 2FA logins.                                                                                                                                                                                                                                      |
| **M-4**  | TOTP password confirmation & authenticated password throttling                              | **Fixed**           | `totpEnable` requires `checkCurrentPassword`, all 4 password checks are rate-limited (`password:${userId}`), and `changePassword` rotates the active session.                                                                                                                                                                                                                                                                                                 |
| **M-5**  | Share cookie UTF-8 `RangeError` & non-expiring tokens                                       | **Fixed**           | `Buffer` byte-length check + HMAC-signed server-side `exp` timestamp implemented (`share.ts:13-57`, `share.test.ts`).                                                                                                                                                                                                                                                                                                                                         |
| **M-6**  | Over-broad disclosure & missing re-authorization                                            | **Fixed**           | `alerts.list` masks targets for non-managers; `apiKeys.listAll` filters superadmin/inaccessible sites; `exports.status` returns generic error & re-checks access; `/api/exports/$jobId` re-checks website access. _(Adjacent note: `api-keys/revoke-any.ts:22` still doesn't verify website membership for non-superadmins.)_                                                                                                                                 |
| **M-7**  | `sendMail` metadata blocking & `transport.close()`                                          | **Fixed**           | Blocks `0.0.0.0/8`, `169.254.0.0/16`, `::`, `fe80::/10`, `fd00:ec2::254` (incl. IPv4-mapped IPv6) and closes transport in `finally` (`packages/shared/src/server.ts:75-133`, `server.test.ts`).                                                                                                                                                                                                                                                               |
| **M-8**  | `eventPath` validation before `tracker.js` substitution                                     | **Fixed**           | Regex validation in Go (`handler.go:31, 93-97`) + Postgres `CHECK` constraint (`0004_tracker_path_checks.sql`).                                                                                                                                                                                                                                                                                                                                               |
| **M-9**  | `ExcludesPath` bypass & empty `url_path` fragmentation                                      | **Fixed**           | `cleanPath` normalizes `""` → `"/"` and resolves dot/duplicate segments before `ExcludesPath` and storage (`service.go:197-210, 291-299`).                                                                                                                                                                                                                                                                                                                    |
| **M-10** | Case-insensitive `Bearer ` & auth-before-website oracle                                     | **Fixed**           | Case-insensitive `bearerToken` rejecting malformed headers with `401`; `key == nil` checked before `site == nil`. _(Minor: `site == nil` still precedes `!key.Allows` for expired/scoped keys.)_                                                                                                                                                                                                                                                              |
| **M-11** | Deterministic salt tradeoff & HMAC field framing                                            | **Partially Fixed** | Tradeoff documented in `privacy/hash.go:46-49`; neither ephemeral salts nor HMAC length-prefixing implemented (tiny edge case: IPv6 zone ID containing `\|`).                                                                                                                                                                                                                                                                                                 |
| **M-12** | Hardcoded ingest rate limits & `429` headers                                                | **Partially Fixed** | `RATE_LIMIT_PER_SECOND` / `RATE_LIMIT_BURST` env config + `Retry-After` & `ACAO: *` on `429` fixed (`config.go:36-37`, `server.go:52-58`). **Remaining:** no separate/higher limit for authenticated API keys.                                                                                                                                                                                                                                                |
| **M-13** | Server events `Payload.IP` trim, `distinctId` visitor seed, README                          | **Fixed**           | Trims `Payload.IP`, seeds `VisitorID` from `"id:" + p.ID` when IP+UA empty, and updated `packages/sdk/README.md:446-468`.                                                                                                                                                                                                                                                                                                                                     |
| **M-14** | Writer clamping/clear, `parseReferrer`, vital caps & partial enqueue                        | **Partially Fixed** | Writer `max(..., 1)` + `clear(batch)`, `www.` stripping, and `rateVital` upper bounds fixed. **Remaining:** `parseReferrer` (`event.go:139-153`) still allows non-`http(s)` schemes and doesn't drop `site.AllowsHost(host)`; `handleVitals` (`service.go:139-166`) still partially enqueues on overload.                                                                                                                                                     |
| **M-15** | Browser SDK & `tracker.ts` robustness                                                       | **Partially Fixed** | Fixed `onTitle` rapid-nav race, `hashRouting` `#//...` & duplicate query params, 100-item queue cap, `ignored` early return, empty `websiteId`, `isBrowser()` `document` check, empty `data-beacon-event`, `tracker.ts` `hasOwnProperty` + `<script type="module">`. **Remaining:** `onTitle` (`core.ts:357-361`) still observes all of `document.documentElement`; no `destroy()`; malformed `config.endpoint` in `init()` still throws outside `try/catch`. |
| **M-16** | Framework adapter bugs                                                                      | **Partially Fixed** | **Nuxt:** Fixed (`runtimeConfig` + `app:suspense:resolve`). **Astro:** exported type only; still missing `typeof document` guard, idempotency, and `\u003c` escape (`astro.ts:14-29`). **TanStack Router:** SSR guard fixed, still drops unsubscribe (`tanstack-router.ts:23`). **React (`react.ts:10`) & Solid (`solid.ts:20-59`):** Not Fixed.                                                                                                              |
| **M-17** | ClickHouse `getFunnel`, `getWebVitals`, sorting keys, Date precision                        | **Partially Fixed** | `getFunnel` (0-step/32-step/ms/`strict_increase`/filters/spill), `getWebVitals` (filters + deterministic quantile), and DST wall-clock dedup fixed (`@clickhouse/client@1.25.0` already preserves ms on scalar `Date`s). **Remaining:** `0001_events.sql` / `0002_web_vitals.sql` sorting keys unchanged.                                                                                                                                                     |
| **M-18** | Postgres FK indexes, CHECK constraints, `lock_timeout`                                      | **Fixed**           | Added 2 FK indexes + 4 CHECKs (`0002_fk_indexes_and_checks.sql`) + tracker path CHECK (`0004_tracker_path_checks.sql`) + `lock_timeout: 300_000` (`migrate.ts:18`).                                                                                                                                                                                                                                                                                           |
| **M-19** | Nginx TLS redirect, security headers, buffering, gzip                                       | **Partially Fixed** | `ssl_session_tickets off`, `nosniff`/`DENY`/`Referrer-Policy`, `location /` buffering, and `gzip_proxied any` fixed. **Remaining:** no `Content-Security-Policy` header + TLS redirect bugs noted in **Regressions #3**.                                                                                                                                                                                                                                      |
| **M-20** | Worker shutdown, webhook errors/mentions, queue caps, healthcheck, pruning                  | **Partially Fixed** | Shutdown 25s deadline + `allSettled`, `UnrecoverableError` on malformed/3xx/4xx, `res.destroy()`, Discord `allowed_mentions` + Slack escaping, `removeOnFail.count: 5000`, `Object.hasOwn`, worker `HEALTHCHECK`, and `pruneExpired` TOCTOU/`rowCount` all fixed. **Remaining:** optional HMAC webhook signing not implemented.                                                                                                                               |
| **M-21** | Dashboard panel form, state & polling bugs                                                  | **Partially Fixed** | 9/10 fixed (`SharingCard`, `ExportDialog`, `GeneralSettingsForm`, `AppShell` logout, `TwoFactorCard`, `EventsPanel`, `AddAnnotationDialog`, `WebVitalsPanel`, `CopyBlock`/`ThemeToggle`). **Remaining:** `timeseries-chart.tsx:58` still zips by array index `i`, misaligning >120d custom uneven-month spans and skipped spring-forward boundaries.                                                                                                          |
| **M-22** | Confirmations, pending states, loading/error UI, unique form IDs                            | **Fixed**           | Added `ConfirmDialog` (replacing `window.confirm`), pending states on all mutations, `QueryError` + skeletons across all panels/routes, and `useId()` + ARIA bindings across `components/form/*`. _(Minor visual nit: `live-panel.tsx:149-163` renders `0 visitors` underneath `<QueryError />` on realtime error.)_                                                                                                                                          |
| **M-23** | Snippet drift & tooling config gaps                                                         | **Fixed**           | `SnippetPanel` stub includes `identify`/`page` + `Content-Type`; `package.json:18` `format:check` captures `2>&1`; `.oxlintrc.json` expanded `no-restricted-imports` and `react` scopes.                                                                                                                                                                                                                                                                      |

---

## Low Findings & Polish Status

1. **Dashboard API & Validation Hygiene (`Low 1`) — Partially Fixed:**
   - **Fixed:** `/api/rpc/$` `BodyLimitPlugin`, badge `z.uuid()` + `nosniff`/`CSP`, exports `nosniff` + `info.isFile()`, `list-sessions` expiry filter, strict `Bearer ` regex, `share/get` locked response stripping, `/api/health` 503 `{ ok: false }`, `retry-job` `isFailed()` check, `websites.ts` Zod IP/CIDR union, `mailFrom` CR/LF regex, `23505` conflict handling via `pg-error.ts`.
   - **Still open:** `/api/v1/annotations` (`annotations.ts:13`) checks `Content-Length` only (bypassed by `Transfer-Encoding: chunked`, and parses JSON pre-auth); `isSameOrigin` (`request.ts:38`) still ignores protocol scheme; `hasPgCode(..., "23503")` in `pg-error.ts` is unused in `set-website-role.ts`.
2. **Go Ingest Minor Edge Cases (`Low 2`) — Partially Fixed:**
   - **Fixed:** `AllowsHost` trailing `.`/empty labels, `parsePrefixes` IPv4-in-IPv6 unmap, `ua.go` Cubot exemption, `firstLanguage` trim, `formatNumber` `'g'` formatting, `TypeIdentify` empty `p.ID`, `INGEST_PREFIX` validation, `serveScript` atomic cache + `ETag`/`304`, `json.Decoder` trailing garbage + `413`, `touchLoop` map pruning, `clickhouse.Open` LZ4 + `DialTimeout`.
   - **Still open:** No browser SDK `reset()`, `LowCardinality` columns still clipped at 500 chars, no optional TLS in `clickhouse.Open`, no GeoIP reload/atomic-rename guidance.
3. **Browser SDK Minor Edge Cases (`Low 3`) — Partially Fixed:**
   - **Fixed:** Double `replaceState` superseding, `__proto__`-safe `Object.fromEntries` props.
   - **Still open:** `screen.width`/`height` not rounded with `Math.round()` (`core.ts:143`).
4. **Docker, Infra & Schema Hygiene (`Low 4`) — Partially Fixed:**
   - **Fixed:** `.dockerignore` `**/*.mmdb` + `geoip`, `services/ingest/Dockerfile` `prune` stage, `apps/dashboard/Dockerfile` root-owned `.output` + `/dev/tcp` `HEALTHCHECK`, `cap_drop: [ALL]` + `no-new-privileges`, `.env.example` `COOKIE_SECURE`/`DIGEST_CRON`/`ANOMALY_CRON`, `relations.ts` additions, `seed-events.ts` vitals batching + `finally` cleanup.
   - **Still open:** Mutable base image tags, no container memory limits, unescaped password URL interpolation, unconditional port `443` publish in `docker-compose.yml`.
5. **Frontend, Examples & Docs Polish (`Low 5`) — Partially Fixed:**
   - **Fixed:** `UserDialog` `"Profile"` label + self-edit invalidation, website delete cache invalidations, timezone alias handling in `website-form-fields.tsx`, `BreakdownCard` cleanup, nested `TooltipProvider` removal, `sidebar_state` `SameSite=Lax`, `examples/server` HTML escaping + `host` fallback, `examples/vue` unmatched title, `examples/tanstack-router` single `<title>`, `CODING_GUIDELINES.md` / `packages/shared/src/server.ts` ESLint comments, `.oxlintrc.json` `**/.vinxi/**`.
   - **Still open:** `CreateWebsiteDialog` form reset on close/reopen, `sonner.tsx:6` hardcoded `theme="system"`, `tw-animate-css` still absent, `examples/react-vite/src/main.tsx` per-route `<title>`, `examples/next/app/pageviews.tsx:12` not passing `pathname`/`search` to `page()`, `examples/{astro,nuxt,sveltekit}` missing `typecheck` scripts, `pnpm-workspace.yaml:11-14` temporary `minimumReleaseAgeExclude`.

---

## Test Coverage & Verification Gaps (Updated)

Significant test coverage was added during remediation (`alerts.test.ts`, `websites.test.ts`, `second-factor.test.ts`, `share.test.ts`, `request.test.ts`, `unlock.test.ts`, `set-website-role.test.ts`, `exports.worker.test.ts`, `notifications.worker.test.ts`, `analytics.test.ts`, `packages/shared/src/index.test.ts`, plus expanded Go, SDK, and `date-range` tests).

Remaining high-value test gaps:

- **Worker & Infra:** `postWebhook` 3xx/4xx/5xx/mixed-DNS tests; `maintenance.worker` tests; `backup.sh`/`restore.sh` roundtrip & `nginx -t` CI check.
- **Dashboard backend:** `login` 2FA/rate-limit flow (incl. 19-char backup codes with spaces), `setupAdmin` concurrency, `session.ts` sliding refresh on 404/410, `/api/v1/*` routes (chunked body limit, badge rate limit), and IDOR tests across `alerts`/`funnels`/`annotations`/`exports`.
- **Go ingest:** `cache/store.go` (`loadKeys`, `LISTEN/NOTIFY`) and `enrich/geo.go` remain at 0% unit coverage.
- **Dashboard frontend:** No component/UI tests yet (forms, dialogs, `UNAUTHORIZED` cache clearing).

---

## Remaining Action Items (Prioritized)

1. **Quick Bug & Regression Fixes (Immediate):**
   - Trim & raise max length on `loginInputSchema.totpCode` (`lib/schemas/auth.ts:16`, e.g., `.trim().max(32)`).
   - Store raw `lcpStart` in `packages/sdk/src/core.ts` and subtract `activation()` after activation/report time; attach `visibilitychange` on `document`.
   - Fix `FILTER_COLUMNS.country` → `"toStringCutToZero(country)"` (`packages/db-clickhouse/src/analytics.ts:28`).
   - Move conditional `UPDATE alert_rules ... RETURNING` _before_ `enqueue()` in `notifications.worker.ts:263-288` (and guard `sendDigest` similarly).
   - Expand `csvSafe` (`exports.worker.ts:13`) to neutralize leading `\n` and leading spaces before `=|+|-|@`.
   - Fix `tls.conf.template:24-31` port-80 redirect (replace `default.conf` or handle empty `Host` and default `:443` cleanly).
2. **Remaining Security & Reliability Hardening:**
   - Reject `http:` and `url.username`/`url.password` in `postWebhook` (`webhook.ts:85-87`), and add `2002::/16` + `2001::/32` to `isPublicIp`.
   - Attach `.on("error", ...)` listeners to `createRedisConnection` (`connection.ts`) and dashboard `redis`/`queues` (`services.ts`).
   - Acquire `assertOtherSuperadminRemains` lock whenever `input.role !== "superadmin"` (or re-read `target.role` inside the transaction) in `users/update.ts:56`.
   - Enforce `AUTH_SECRET` length ≥ 32 and plan `v2:` HKDF + AAD key separation (`H-1`); enforce streaming byte cap on `/api/v1/annotations` (`Low 1`); check scheme in `isSameOrigin` (`Low 1`); attach `auth.setCookie` on `/api/exports/$jobId` error paths (`M-2`); avoid double-counting `login:email` on `totp_required` (`M-3`); add rate limit on `/api/v1/badge/$websiteId` (`M-1`); catch `23503` in `set-website-role.ts`.
3. **Remaining SDK, Analytics, Ops & Polish:**
   - Fix remaining SDK adapters (`astro.ts`, `tanstack-router.ts`, `react.ts`, `solid.ts`), `core.ts` (`document.head` for `onTitle`, `Math.round` screen, `try/catch` around `init`), `parseReferrer` scheme/`AllowsHost`, and `handleVitals` pre-validation (`M-14`–`M-16`, `Low 3`).
   - Route `client.*` form `UNAUTHORIZED` errors through a shared deduplicated handler and skip `retry` on `UNAUTHORIZED` (`H-23.5`); align `TimeseriesChart` comparison by calendar/offset rather than array index (`M-21`).
   - Migrate ClickHouse backup/restore to native `BACKUP DATABASE` (`C-3`) and retention to ClickHouse `TTL` (`H-16`); add CSP header (`M-19`), optional webhook HMAC signing (`M-20`), and clean up remaining `Low 4`/`Low 5` items.
