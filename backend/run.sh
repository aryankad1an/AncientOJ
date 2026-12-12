#!/usr/bin/env bash
# Everything the API needs, then the API: venv, database, migrations, starting content.
set -euo pipefail
cd "$(dirname "$0")"

# a venv from an older Python, or from before a dependency was added, is rebuilt or topped up
PY="${PYTHON:-python3.12}"
if [ ! -x .venv/bin/python ] || ! .venv/bin/python -c 'import sys; sys.exit(sys.version_info < (3, 12))'; then
  echo "→ creating venv"
  rm -rf .venv
  "$PY" -m venv .venv
fi
if ! cmp -s requirements.txt .venv/.installed; then
  echo "→ installing packages"
  .venv/bin/pip install -q -r requirements.txt
  cp requirements.txt .venv/.installed
fi

./db.sh start
.venv/bin/alembic -q upgrade head
.venv/bin/python -m app.cli import

exec .venv/bin/uvicorn app.main:app --reload --reload-dir app --port "${PORT:-8000}"
