#!/usr/bin/env bash
# Exercise the FastAPI test client against a real judge, Labs and a disposable database.
set -euo pipefail
cd "$(dirname "$0")"
net=aoj-workflow-$$
docker build -q --target test -t ancientoj/judge-test ../judge >/dev/null
docker build -q --target test --build-context data=../frontend/data -t ancientoj/labs-test ../labs >/dev/null
docker network create "$net" >/dev/null
cleanup() {
  docker rm -f "$net-labs" "$net-judge" "$net-db" >/dev/null 2>&1 || true
  docker network rm "$net" >/dev/null 2>&1 || true
}
trap cleanup EXIT
docker run -d --name "$net-db" --network "$net" -p 127.0.0.1::5432 \
  -e POSTGRES_PASSWORD=test -e POSTGRES_DB=workflow_test postgres:17-alpine >/dev/null
docker run -d --name "$net-judge" --network "$net" -p 127.0.0.1::8080 \
  --cap-add SYS_ADMIN --cgroupns private --security-opt apparmor=unconfined \
  --tmpfs /judge/work:exec,mode=0711 ancientoj/judge-test /judge/target/release/judge >/dev/null
for i in {1..60}; do
  if docker exec "$net-db" pg_isready -h 127.0.0.1 -U postgres -q; then break; fi
  sleep 0.5
done
docker run -d --name "$net-labs" --network "$net" -p 127.0.0.1::8091 \
  -e DATABASE_URL="postgres://postgres:test@$net-db:5432/workflow_test" \
  -e JUDGE_URL="http://$net-judge:8080" ancientoj/labs-test /labs/target/release/labs >/dev/null
export TEST_DATABASE_URL="postgresql+psycopg://postgres:test@$(docker port "$net-db" 5432)/workflow_test"
export LABS_URL="http://$(docker port "$net-labs" 8091)"
export LABS_KEY=dev-labs-key
export JUDGE_URL="http://$(docker port "$net-judge" 8080)"
for service in "$JUDGE_URL" "$LABS_URL"; do
  curl --retry 10 --retry-connrefused --retry-delay 1 -fsS "$service/health" >/dev/null
done
.venv/bin/python -m pytest -q tests/judging_workflow.py
