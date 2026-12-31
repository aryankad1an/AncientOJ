<div align="center">

<h1>
  <picture>
    <source media="(prefers-color-scheme: light)" srcset="docs/logo/light.svg">
    <source media="(prefers-color-scheme: dark)" srcset="docs/logo/dark.svg">
    <img src="docs/logo/dark.svg" alt="AncientOJ" width="180">
  </picture>
</h1>

**[ancientoj.dev](https://ancientoj.dev)**

[![Tests](https://github.com/aryankad1an/AncientOJ/actions/workflows/tests.yml/badge.svg)](https://github.com/aryankad1an/AncientOJ/actions/workflows/tests.yml)
[![Licence: MIT](https://img.shields.io/badge/licence-MIT-blue.svg)](LICENSE)

</div>

AncientOJ is an online judge and an open archive of algorithms: problems, the
editorials that explain them, and the discussion around both.

Solve a problem in C++20, Python 3, Java 17 or Rust and you get a verdict for
each test. You can also write about problems on the blog and set your own.

This repository is the source of the live site,
[ancientoj.dev](https://ancientoj.dev), which runs what is merged into `main`.
It is open so the people who use the site can fix and improve it. It is not
packaged for hosting your own copy.

## What is on the site

| Section        | What you can do there                                                         |
| -------------- | ----------------------------------------------------------------------------- |
| Problemset     | Read a problem, write a solution beside it, run the samples and submit         |
| Blog           | Write entries in Markdown with maths, comment and vote                         |
| Labs           | Set a problem, alone or with co-authors: statement, tests, validator, checker  |
| Profiles       | See somebody's submissions, problems and entries                               |
| Inbox          | Get mentions, comments and replies, and message other members                  |
| Help           | Search the guides to solving problems, verdicts, accounts and setting problems |

Edu and organisations are still under construction.

## Run it locally

You need Docker with a recent Compose v2. On Linux, the judge also needs
cgroup v2.

```bash
git clone https://github.com/aryankad1an/AncientOJ.git
cd AncientOJ
docker compose up --build -d
```

The site is at <http://localhost:3000>. Set `WEB_PORT` to use another port. You
don't need to change anything else to work on the site, but
[`.env.example`](.env.example) lists every setting.

The database starts empty, with no accounts and no problems. Sign up on the site,
then make yourself an operator so you can approve problems and feature entries:

```bash
docker compose exec api python -m app.cli operator YOUR_HANDLE
```

To get a problem to solve, write one in Labs, publish it, then approve it. The
guide "Creating a problem" in the site's help goes through every step.

You can check the judge without a problem by sending it solutions directly:

```bash
python3 judge/try.py                   # every example, test by test
python3 judge/try.py my.cpp            # one file, against judge/examples/sum
```

Other commands you may want:

```bash
docker compose ps                                  # each service and its health
docker compose logs -f api                         # one service's output
docker compose exec db psql -U ancientoj           # the database
docker compose exec api python -m app.cli testers  # accounts to mention while trying things out
docker compose down                                # stop; add -v to delete the database too
```

The [backend README](backend/README.md) covers the rest of `app.cli`.

## How it is built

| Folder      | What it is                                                              | Built with                   |
| ----------- | ----------------------------------------------------------------------- | ---------------------------- |
| `frontend/` | The website                                                             | Next.js 16, React, TypeScript |
| `backend/`  | The API: accounts, the blog, profiles, problems, submissions            | FastAPI, GraphQL, Postgres   |
| `judge/`    | Compiles solutions and runs them under time and memory limits           | Rust, Linux cgroups          |
| `labs/`     | Keeps problem projects, builds their tests and gets them ready to publish | Rust, Postgres             |
| `e2e/`      | Tests of the whole site                                                 | pytest                       |
| `docs/`     | Guides, and the plan each part was built from                           |                              |

The browser sends GraphQL to the website at `/api/graphql`, and Next.js forwards
it to the API. Server-rendered pages call the API directly, with the same client
and session cookie. The API queues every run and submission and sends them to the
judge in turn, one at a time for each member. Project requests go to Labs, which
runs setters' programs on the same judge.

[`compose.yaml`](compose.yaml) runs these as separate services:

| Service   | What it does                                                    | Port                       |
| --------- | --------------------------------------------------------------- | -------------------------- |
| `web`     | Serves the website and forwards `/api` to `api`                 | `WEB_PORT` (3000)          |
| `api`     | Runs FastAPI once `migrate` has finished                        | 8000, between containers only |
| `migrate` | Updates the schema, loads any problems in `backend/seed/`, then exits | none                 |
| `db`      | Runs Postgres 17, the site's only database, in the `db` volume  | 5432, between containers only |
| `judge`   | Runs solutions and setters' programs                            | `JUDGE_PORT` (8090)        |
| `labs`    | Keeps and builds Labs projects, in a schema of the same database | `LABS_PORT` (8091)        |
| `caddy`   | Serves the live site over HTTPS; off unless you pass `--profile public` | 80 and 443         |

The `web`, `judge` and `labs` ports are open to your own machine only, never to
the network.

## Run the tests

The frontend checks need Node.js (CI uses version 24) and no running services:

```bash
cd frontend
npm ci
npm test
npx next typegen && npx tsc --noEmit
npm run lint
npm run data:check
```

The other suites need Docker. Those that use pytest also need Python 3.12. Each
one starts what it needs and removes it afterwards, so your local site and its
data are left alone. Run them from the repository root:

```bash
backend/test.sh                # the API
judge/test.sh                  # the judge
labs/test.sh                   # Labs
backend/test-workflow.sh       # the API with a real judge and Labs
e2e/test.sh                    # the whole site, as compose.yaml starts it
```

## Contribute

Bug reports, unclear problem statements and feature ideas are all welcome as
[issues](https://github.com/aryankad1an/AncientOJ/issues).

**Report security problems to the maintainer privately, never in a public
issue.** The site is live, so until a hole is fixed, anyone who reads about it
could use it.

To change the code:

1. Find or open an issue that describes the change.
2. Fork the repository and branch from `main`.
3. Make the change and try it on the local site.
4. Add a test for any new behaviour that no existing test covers.
5. Open a pull request against `main` and name the issue it closes.

GitHub runs every suite on each pull request, and a maintainer reviews and merges
it. The suites then run again on `main`. If they all pass, the change goes live
on [ancientoj.dev](https://ancientoj.dev) by itself.

The code follows two conventions:

- Build the interface from the primitives in `frontend/components/ui/`. If none
  fits, add one there. The [design guide](docs/design.md) lists them.
- Write each commit message as a plain sentence about what the site now does.

If you edit the GraphQL schema or a named query, regenerate the TypeScript
documents and commit them with your change. Run `backend/test.sh` once first,
since it sets up the Python environment:

```bash
backend/.venv/bin/python backend/scripts/generate_graphql.py
```

## Documentation

- [How the site works](docs/site.md): every page, how judging and publishing
  work, and what Labs does with a project
- [Design guide](docs/design.md): type, colour, motion and the UI primitives
- [GraphQL guide](docs/graphql.md): requests, errors, limits and schema changes
- [Backend README](backend/README.md): code layout, operator commands and
  migrations
- Plans for the [blog and profiles](docs/blog-profiles/PRD.md),
  [inbox](docs/inbox/PRD.md), [judge](docs/judge/PRD.md),
  [problemset](docs/problemset/PRD.md),
  [submission workspace](docs/submission-workspace/PRD.md),
  [editor languages](docs/editor-languages/PRD.md) and [Labs](docs/labs/PRD.md).
  They were written before the code, so where the two differ, trust the code.

## Licence

AncientOJ is available under the [MIT Licence](LICENSE).
