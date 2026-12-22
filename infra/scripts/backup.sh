#!/usr/bin/env bash
# Backs up the running production stack: Postgres (pg_dump custom format), the ClickHouse
# analytics tables (Native format, gzipped) and Redis (RDB snapshot of queues and schedules).
# Usage: infra/scripts/backup.sh [output-dir]   (default: backups/<UTC timestamp>)
set -euo pipefail
# Dumps hold password hashes and encrypted secrets: owner-only files and directories.
umask 077

# A relative output dir is relative to the caller, so resolve it before cd.
if [ $# -gt 0 ]; then
  mkdir -p "$1"
  out="$(cd "$1" && pwd)"
fi

cd "$(dirname "$0")/../.."
out="${out:-backups/$(date -u +%Y%m%dT%H%M%SZ)}"
mkdir -p "$out"

# Dumps land in a staging dir and move into place only when all of them succeeded.
tmp="$(mktemp -d "$out/.partial.XXXXXX")"
trap 'rm -rf "$tmp"' EXIT

docker compose exec -T postgres sh -c 'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" --format=custom' \
  > "$tmp/postgres.dump"

# clickhouse-client reads CLICKHOUSE_USER / CLICKHOUSE_PASSWORD from the container env.
for table in events web_vitals hourly_stats js_errors imported_stats search_stats; do
  docker compose exec -T clickhouse clickhouse-client --query "SELECT * FROM analytics.$table FORMAT Native" \
    | gzip > "$tmp/$table.native.gz"
done

# A consistent RDB snapshot streamed from the server to stdout, with no temp file left in the
# container; AOF stays untouched. redis-cli's own messages go to stderr.
docker compose exec -T redis redis-cli --rdb - > "$tmp/redis.rdb"

mv "$tmp"/* "$out"/
echo "Backup written to $out"
