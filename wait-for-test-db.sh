#!/usr/bin/env bash
# Called by the disposable Docker suites. Only the final Postgres process accepts TCP.
set -euo pipefail
container=$1
user=$2
database=$3
for _ in {1..60}; do
  if docker exec "$container" pg_isready -h 127.0.0.1 -U "$user" -d "$database" -q; then
    exit 0
  fi
  sleep 0.5
done
echo "PostgreSQL in $container did not become ready for $database within 30 seconds" >&2
docker logs --tail 20 "$container" >&2 || true
exit 1
