#!/usr/bin/env bash
# The project's own Postgres: data in backend/.pgdata, port 5433, this machine only.
#   ./db.sh start | stop
set -euo pipefail
cd "$(dirname "$0")"

BIN="${PG_BIN:-}"
if [ -z "$BIN" ]; then
  for d in /opt/homebrew/opt/postgresql@*/bin /usr/local/opt/postgresql@*/bin /usr/lib/postgresql/*/bin; do
    [ -x "$d/initdb" ] && BIN="$d"
  done
fi
[ -n "$BIN" ] || { echo "Postgres not found; install it or set PG_BIN" >&2; exit 1; }

PORT=5433
DATA="$PWD/.pgdata"

case "${1:-start}" in
  start)
    if [ ! -f "$DATA/PG_VERSION" ]; then
      echo "→ creating database cluster"
      "$BIN/initdb" -D "$DATA" -U ancientoj --auth=trust --encoding=UTF8 --locale=C >/dev/null
    fi
    if ! "$BIN/pg_ctl" -D "$DATA" status >/dev/null 2>&1; then
      "$BIN/pg_ctl" -D "$DATA" -w -l "$DATA/server.log" \
        -o "-p $PORT -c listen_addresses=127.0.0.1 -c unix_socket_directories=''" start >/dev/null
    fi
    for db in ancientoj ancientoj_test; do
      "$BIN/psql" -h 127.0.0.1 -p $PORT -U ancientoj -d postgres -tAc \
        "select 1 from pg_database where datname='$db'" | grep -q 1 ||
        "$BIN/createdb" -h 127.0.0.1 -p $PORT -U ancientoj "$db"
    done
    ;;
  stop) "$BIN/pg_ctl" -D "$DATA" -w stop ;;
  *) echo "usage: $0 start|stop" >&2; exit 2 ;;
esac
