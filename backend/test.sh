#!/usr/bin/env bash
# The API's tests, against a Postgres of their own in Docker that is thrown away
# afterwards (made in the C collation, as compose makes the real one).
#   backend/test.sh [pytest arguments]
set -euo pipefail
cd "$(dirname "$0")"

# a venv from an older Python, or from before a dependency was added, is rebuilt or topped up
PY="${PYTHON:-python3.12}"
if [ ! -x .venv/bin/python ] || ! .venv/bin/python -c 'import sys; sys.exit(sys.version_info < (3, 12))'; then
  echo "→ creating venv"
  rm -rf .venv
  "$PY" -m venv .venv
fi
if ! cat requirements.txt requirements-dev.txt | cmp -s - .venv/.installed; then
  echo "→ installing packages"
  .venv/bin/pip install -q -r requirements.txt -r requirements-dev.txt
  cat requirements.txt requirements-dev.txt > .venv/.installed
fi

db=aoj-api-test-$$
trap 'docker rm -f "$db" >/dev/null 2>&1 || true' EXIT

docker run -d --name "$db" -p 127.0.0.1::5432 \
  -e POSTGRES_USER=ancientoj -e POSTGRES_PASSWORD=test -e POSTGRES_DB=ancientoj_test \
  -e POSTGRES_INITDB_ARGS="--locale=C --encoding=UTF8" postgres:17-alpine >/dev/null
# the image restarts its server once set up, so ask over TCP, which only the final one answers
until docker exec "$db" pg_isready -h 127.0.0.1 -U ancientoj -d ancientoj_test -q; do sleep 0.5; done

export TEST_DATABASE_URL="postgresql+psycopg://ancientoj:test@$(docker port "$db" 5432)/ancientoj_test"
.venv/bin/python -m pytest "$@"
