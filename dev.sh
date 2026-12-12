#!/usr/bin/env bash
# Boot both halves of AncientOJ. Ctrl-C stops everything.
set -euo pipefail
cd "$(dirname "$0")"

if [ ! -d frontend/node_modules ]; then
  echo "→ installing frontend deps"
  (cd frontend && npm install)
fi

trap 'kill 0' EXIT INT TERM

echo "→ API   http://127.0.0.1:8000/health"
# venv, database, migrations and starting content are its business
backend/run.sh &

echo "→ Web   http://localhost:3000"
(cd frontend && npm run dev) &

wait
