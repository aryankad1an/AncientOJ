#!/usr/bin/env bash
# The whole site, built and started as compose.yaml starts it, and used through
# its front door as a browser uses it. The stack has a name, ports and a
# database of its own, and is thrown away afterwards: one that is running, and
# its data, are left alone.
#   e2e/test.sh [pytest arguments]
set -euo pipefail
cd "$(dirname "$0")/.."
backend/venv.sh
PY=backend/.venv/bin/python

export COMPOSE_PROJECT_NAME=aoj-site-test-$$
read -r WEB_PORT JUDGE_PORT LABS_PORT < <("$PY" -c '
import socket
held = [socket.create_server(("127.0.0.1", 0)) for _ in range(3)]
print(*(s.getsockname()[1] for s in held))')
export WEB_PORT JUDGE_PORT LABS_PORT
# what is set for a real one stays out of this one
export SITE_ORIGINS="http://localhost:$WEB_PORT" COOKIE_SECURE=false RESEND_API_KEY= OPENAI_API_KEY=

finish() {
  code=$?
  [ $code = 0 ] || docker compose logs --tail 20 >&2 || true
  docker compose down -v --timeout 2 >/dev/null 2>&1 || true
  exit $code
}
trap finish EXIT

docker compose build -q
docker compose up -d --no-build --wait --quiet-pull
SITE_URL="http://localhost:$WEB_PORT" "$PY" -m pytest -q -p no:cacheprovider e2e/test_site.py "$@"
