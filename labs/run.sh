#!/usr/bin/env bash
# Labs beside `./dev.sh`: built and run as a container (no Rust toolchain needed
# here), keeping projects in the project's own Postgres (backend/db.sh, port
# 5433) and running setters' programs on the judge (`docker compose up -d judge`,
# port 8090). It listens where the API looks for it: 127.0.0.1:8091.
#   labs/run.sh
set -euo pipefail
cd "$(dirname "$0")"

docker build -q --build-context data=../frontend/data -t ancientoj/labs . >/dev/null
echo "→ Labs  http://127.0.0.1:${LABS_PORT:-8091}/health"
# the container reaches this machine's loopback through host.docker.internal
exec docker run --rm --name aoj-labs-dev \
  -p "127.0.0.1:${LABS_PORT:-8091}:8081" \
  -e PORT=8081 \
  -e DATABASE_URL="postgres://ancientoj@host.docker.internal:5433/ancientoj" \
  -e JUDGE_URL="http://host.docker.internal:${JUDGE_PORT:-8090}" \
  -e LABS_KEY="${LABS_KEY:-dev-labs-key}" \
  ancientoj/labs
