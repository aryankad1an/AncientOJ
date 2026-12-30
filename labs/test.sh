#!/usr/bin/env bash
# Labs' tests, in the image it builds in (no Rust toolchain needed here),
# against a Postgres of their own that is thrown away afterwards.
#   labs/test.sh [cargo test arguments]
set -euo pipefail
cd "$(dirname "$0")"

net=aoj-labs-test-$$
db=$net-db
cleanup() {
  docker rm -f "$db" >/dev/null 2>&1 || true
  docker network rm "$net" >/dev/null 2>&1 || true
}
trap cleanup EXIT

docker network create "$net" >/dev/null
docker run -d --name "$db" --network "$net" -e POSTGRES_PASSWORD=labs -e POSTGRES_DB=ancientoj postgres:17-alpine >/dev/null
docker build -q --target test --build-context data=../frontend/data -t ancientoj/labs-test . >/dev/null

bash ../wait-for-test-db.sh "$db" postgres ancientoj
# what Labs reads of the API's tables, as the API keeps them
docker exec -i "$db" psql -q -v ON_ERROR_STOP=1 -U postgres -d ancientoj <<'SQL' >/dev/null
CREATE TABLE users (id bigint PRIMARY KEY, handle varchar(24) NOT NULL,
                    operator boolean NOT NULL DEFAULT false);
CREATE TABLE problems (id serial PRIMARY KEY, code varchar(16) NOT NULL UNIQUE, approved boolean NOT NULL DEFAULT true,
                       withdrawn boolean NOT NULL DEFAULT false);
CREATE TABLE problem_versions (problem_id integer PRIMARY KEY REFERENCES problems (id) ON DELETE CASCADE);
CREATE TABLE code_templates (id bigserial PRIMARY KEY, user_id bigint NOT NULL REFERENCES users (id) ON DELETE CASCADE,
                             kind varchar(16) NOT NULL DEFAULT 'solution', language varchar(16) NOT NULL,
                             name varchar(60) NOT NULL, about varchar(140) NOT NULL DEFAULT '', source text NOT NULL,
                             made_at timestamptz NOT NULL DEFAULT now());
CREATE UNIQUE INDEX uq_code_templates_name ON code_templates (user_id, kind, language, lower(name));
INSERT INTO users VALUES (101, 'ann', false), (102, 'bob', false), (103, 'cat', false), (104, 'opal', true);
INSERT INTO problems (code, approved, withdrawn) VALUES ('AOJ-P901', true, false), ('AOJ-P902', false, true);
INSERT INTO problem_versions SELECT id FROM problems WHERE code = 'AOJ-P901';
CREATE SCHEMA labs;
SQL

docker run --rm --network "$net" \
  -e LABS_TEST_DATABASE_URL="postgres://postgres:labs@$db:5432/ancientoj" \
  ancientoj/labs-test cargo test --release "$@"
