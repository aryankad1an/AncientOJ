#!/usr/bin/env bash
# The services together: the API against a real judge, a real Labs and a database
# of their own, all thrown away afterwards.
#   backend/test-workflow.sh [pytest arguments]
set -euo pipefail
cd "$(dirname "$0")"
./venv.sh
net=aoj-workflow-$$
docker build -q --target test -t ancientoj/judge-test ../judge >/dev/null &
docker build -q --target test --build-context data=../frontend/data -t ancientoj/labs-test ../labs >/dev/null
wait $!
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
bash ../wait-for-test-db.sh "$net-db" postgres workflow_test
export TEST_DATABASE_URL="postgresql+psycopg://postgres:test@$(docker port "$net-db" 5432)/workflow_test"
# Labs reads the API's members, so their table comes first, as compose has it
DATABASE_URL="$TEST_DATABASE_URL" .venv/bin/python -m alembic upgrade head 2>/dev/null
docker run -d --name "$net-labs" --network "$net" -p 127.0.0.1::8091 \
  -e DATABASE_URL="postgres://postgres:test@$net-db:5432/workflow_test" \
  -e JUDGE_URL="http://$net-judge:8080" ancientoj/labs-test /labs/target/release/labs >/dev/null
export LABS_URL="http://$(docker port "$net-labs" 8091)"
export LABS_KEY=dev-labs-key
export JUDGE_URL="http://$(docker port "$net-judge" 8080)"
for service in "$JUDGE_URL" "$LABS_URL"; do
  curl --retry 10 --retry-connrefused --retry-delay 1 -fsS "$service/health" >/dev/null
done
.venv/bin/python -m pytest -q tests/judging_workflow.py "$@"
