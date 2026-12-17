# backend

FastAPI serves [GraphQL](../docs/graphql.md) at `POST /graphql`. Next.js forwards
browser requests from `/api/graphql`. The API sends runs and submissions to the
judge (`JUDGE_URL`) and project requests to Labs (`LABS_URL`), authenticating
with `LABS_KEY`. Publishing writes the problem to Postgres. Existing HTTP
routes still serve images, test downloads and clients using the REST API.

It runs as compose's `api` service, and its `migrate` service brings the database up to date
and loads the starting content before the API starts (see the root README).

    app/graph/      GraphQL schema, request limits and resolvers
    app/api/        HTTP routes and shared request handlers
    app/services/   the rules
    app/models/     tables, and what goes over the wire
    app/core/       settings, database, passwords
    migrations/     alembic
    seed/           the problemset `migrate` loads, and what the sections still to be built will
                    need: organisations, the curriculum, the people they name

`app/core/config.py` lists every setting; `DATABASE_URL` is always given.

## By hand

In the running stack, `docker compose exec api python -m app.cli …`:

    python -m app.cli password HANDLE        reset a password
    python -m app.cli feature CODE [--off]   put an entry on the home page, or take it off
    python -m app.cli pin CODE [--off]       pin an entry to the top of the home page, or unpin it
    python -m app.cli operator HANDLE [--off]
                                             let somebody feature and pin from the site,
                                             and approve problems published from Labs
    python -m app.cli testers [COUNT]        make tester_001 … (300 unless told): accounts to
                                             mention while trying things out; nobody can sign in
    python -m app.cli testers --off          remove them all
    python -m app.cli problems [-q]          load the problemset from seed/ again (migrate does it on
                                             every start)
    python -m app.cli tests CODE DIR         add DIR's name.in and name.ans pairs to a problem's tests
    python -m app.cli rejudge [ID ...]       judge submissions again on their problems' tests as they
                                             are now; with no IDs, those judged before their cases
                                             kept which test they were

A password set here has to pass the same strength check as one chosen on the site. `tests` reads
a folder inside the container, so mount it there:

    docker compose run --rm -v "$PWD/path/to/tests:/tests:ro" api python -m app.cli tests p002 /tests

## Tests

    ./test.sh [pytest arguments]

It makes the venv if it is missing (Python 3.12), then runs the tests against a Postgres of their
own in Docker, thrown away afterwards, and never the site's database.

The suite checks the generated GraphQL operations against the schema. After
changing the schema or a named query, run the following from `backend/`.

    .venv/bin/python scripts/generate_graphql.py
    .venv/bin/python scripts/generate_graphql.py --check
    ./test-workflow.sh

The workflow exercises the same operations the site uses against a real judge
and Labs. It judges AOJ-P002, builds and publishes a Labs project, checks public
submission history and downloads a judged answer. Docker removes the services
and their test database after the run.
