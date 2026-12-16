# backend

FastAPI and Postgres: accounts, the blog, profiles, the problemset and submissions. The browser
never calls it directly; the Next.js site forwards `/api/*` here. It sends runs and submissions to
the judge (`JUDGE_URL`), and passes a member's `/labs/*` calls on to the labs service (`LABS_URL`,
vouching for them with `LABS_KEY`). Publishing a Labs project is its own: it writes the problem.

It runs as compose's `api` service, and its `migrate` service brings the database up to date
and loads the starting content before the API starts (see the root README).

    app/api/        routes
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

    ./test-workflow.sh

runs the API through a real judge and Labs (`tests/judging_workflow.py`): AOJ-P002 judged on every
test it generates, and a Labs project taken from its first build to a published problem a member
is judged on. The judge, Labs and the database are made for the run and removed after it.
