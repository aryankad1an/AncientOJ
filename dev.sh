#!/usr/bin/env bash
# Boot both halves of AncientOJ. Ctrl-C stops everything.
set -euo pipefail
cd "$(dirname "$0")"

if [ ! -d backend/.venv ]; then
  echo "→ creating backend venv"
  python3 -m venv backend/.venv
  backend/.venv/bin/pip install -q -r backend/requirements.txt
fi

if [ ! -d frontend/node_modules ]; then
  echo "→ installing frontend deps"
  (cd frontend && npm install)
fi

trap 'kill 0' EXIT INT TERM

echo "→ API   http://127.0.0.1:8000/health"
(cd backend && .venv/bin/uvicorn app.main:app --reload --port 8000) &

echo "→ Web   http://localhost:3000"
(cd frontend && npm run dev) &

wait
