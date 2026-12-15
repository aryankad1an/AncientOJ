# backend

FastAPI and Postgres: accounts, the blog, profiles, the problemset and submissions. The browser
never calls it directly; the Next.js site forwards `/api/*` here. It sends runs and submissions to
the judge (`JUDGE_URL`), and passes a member's `/labs/*` calls on to the labs service (`LABS_URL`,
vouching for them with `LABS_KEY`). Publishing a Labs project is its own: it writes the problem.

    ./run.sh                        venv, database, migrations, starting content, then the API on :8000
    ./db.sh start | stop            the project's own Postgres: data in .pgdata, port 5433

    app/api/        routes
    app/services/   the rules
    app/models/     tables, and what goes over the wire
    app/core/       settings, database, passwords
    migrations/     alembic
    seed/           the sample content: people and entries a new database starts with, and what
                    the sections still to be built will need

Needs Python 3.12 and a Postgres install (any since 14). Postgres can be somewhere else: set
`DATABASE_URL`. `app/core/config.py` lists every setting.

## By hand

    .venv/bin/python -m app.cli password HANDLE        reset a password
    .venv/bin/python -m app.cli feature CODE [--off]   put an entry on the home page, or take it off
    .venv/bin/python -m app.cli pin CODE [--off]       pin an entry to the top of the home page, or unpin it
    .venv/bin/python -m app.cli operator HANDLE [--off]
                                                       let somebody feature and pin from the site,
                                                       and approve problems published from Labs
    .venv/bin/python -m app.cli testers [COUNT]        make tester_001 … (300 unless told): accounts to
                                                       mention while trying things out; nobody can sign in
    .venv/bin/python -m app.cli testers --off          remove them all

A password set here has to pass the same strength check as one chosen on the site.

## Tests

    .venv/bin/pip install -r requirements-dev.txt
    .venv/bin/python -m pytest

They run against `ancientoj_test`, which they wipe, and never the real database.
