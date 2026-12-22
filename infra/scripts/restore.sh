#!/usr/bin/env bash
# Replaces ALL data in the production stack with a backup made by backup.sh. Also works on
# fresh volumes: Postgres is restored first, then `migrate` creates any missing schema.
# Usage: infra/scripts/restore.sh backups/<timestamp>
set -euo pipefail

dir="${1:?Usage: infra/scripts/restore.sh <backup-dir>}"
# A relative backup dir is relative to the caller, so resolve it before cd.
dir="$(cd "$dir" && pwd)"
cd "$(dirname "$0")/../.."

for file in postgres.dump events.native.gz web_vitals.native.gz hourly_stats.native.gz redis.rdb; do
  [ -f "$dir/$file" ] || { echo "Missing $dir/$file" >&2; exit 1; }
done

# Backups made before these tables existed don't have them; they are emptied then.
tables=(events web_vitals hourly_stats js_errors imported_stats search_stats)

# Validate everything before deleting anything.
for table in "${tables[@]}"; do
  [ ! -f "$dir/$table.native.gz" ] || gzip -t "$dir/$table.native.gz"
done
docker compose run --rm --no-deps -T --entrypoint sh redis -c \
  'cat > /tmp/check.rdb && redis-check-rdb /tmp/check.rdb' < "$dir/redis.rdb"

if [ "${RESTORE_CONFIRM:-}" != "yes" ]; then
  read -r -p "This deletes current Beacon data and restores $dir. Type 'restore' to continue: " answer
  [ "$answer" = "restore" ] || { echo "Aborted."; exit 1; }
fi

# clickhouse-client reads CLICKHOUSE_USER / CLICKHOUSE_PASSWORD from the container env.
ch() {
  docker compose exec -T clickhouse clickhouse-client --query "$1"
}

# Counts bytes rather than capturing them: $(...) drops a leading 0x0a (a 10-column Native
# block), and head closing the pipe early must not fail the check.
has_rows() {
  [ "$(gzip -dc "$1" | head -c 1 | wc -c)" -gt 0 ]
}

# Nothing may write while tables are swapped.
docker compose stop ingest dashboard worker
docker compose up -d --wait postgres clickhouse

docker compose exec -T postgres sh -c \
  'pg_restore -U "$POSTGRES_USER" -d "$POSTGRES_DB" --clean --if-exists --no-owner --single-transaction' \
  < "$dir/postgres.dump"

# Upgrades the restored Postgres schema and creates the ClickHouse tables on a fresh volume.
docker compose run --rm migrate

# Detach the rollup view so restoring events does not double-count hourly_stats.
ch "DETACH TABLE analytics.hourly_stats_mv"
trap 'ch "ATTACH TABLE analytics.hourly_stats_mv"' EXIT

for table in "${tables[@]}"; do
  ch "TRUNCATE TABLE analytics.$table"

  # ClickHouse rejects an INSERT with no rows.
  if [ -f "$dir/$table.native.gz" ] && has_rows "$dir/$table.native.gz"; then
    gzip -dc "$dir/$table.native.gz" | ch "INSERT INTO analytics.$table FORMAT Native"
  fi
done

ch "ATTACH TABLE analytics.hourly_stats_mv"
trap - EXIT

# Redis runs with AOF on and ignores dump.rdb at startup, so the snapshot becomes the AOF base.
docker compose stop redis
docker compose run --rm --no-deps -T --entrypoint sh redis -c '
  rm -rf /data/appendonlydir /data/dump.rdb &&
  mkdir /data/appendonlydir &&
  cat > /data/appendonlydir/appendonly.aof.1.base.rdb &&
  echo "file appendonly.aof.1.base.rdb seq 1 type b" > /data/appendonlydir/appendonly.aof.manifest' \
  < "$dir/redis.rdb"

docker compose up -d
echo "Restored $dir"
