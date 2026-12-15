# AncientOJ

An online judge and an open archive of algorithmic knowledge, in one place.
Problems, the editorials that explain them, and the arguments behind both.

The blog, profiles, the problemset and Labs are built: the API keeps them and the
site shows them. Edu and organisations are under construction.

```
frontend/   Next.js 16 · App Router · TypeScript
backend/    FastAPI · Postgres — accounts, the blog, profiles, problems, submissions
judge/      Rust · Docker — runs solutions against tests, under time and memory limits
labs/       Rust · Postgres — Labs' projects: kept, built on the judge, packaged to publish
```

## Run it

```bash
./dev.sh              # both halves
```

or separately:

```bash
cd frontend && npm install && npm run dev      # localhost:3000
backend/run.sh                                 # the API, and its database: localhost:8000
```

### The judge

The judge (`docs/judge/`) is its own service and runs only as a container, since
it needs Linux cgroups. The API sends it every run and submission, at `JUDGE_URL`
(`http://127.0.0.1:8090` unless told). Without it, problems can be read but not judged.

```bash
docker compose up --build -d judge     # localhost:8090
python3 judge/try.py                   # every example, test by test
python3 judge/try.py my.cpp            # one file, against judge/examples/sum
```

Then sign in, open a problem under `/problemset`, press **solve**, and **run samples** or **submit**.
A submission is judged on every test the problem has. `backend/run.sh` loads the sample problems
on every start, each with its samples and the tests `backend/app/services/testgen.py` makes for it:
edge cases, random cases, and full-size cases that a slow solution, an `int` that overflows or a
memory hog fails, answered by a reference solution beside each generator. To give a problem more
tests of your own, put `name.in`/`name.ans` pairs in a folder:

```bash
cd backend && .venv/bin/python -m app.cli tests p002 path/to/tests
```

### Labs

Labs (`docs/labs/`) is its own service too, and runs only as a container. It keeps projects in
a `labs` schema of the same database, runs setters' programs on the judge, and is called by the
API alone, at `LABS_URL` (`http://127.0.0.1:8091` unless told). Without it, `/labs` says the
service is not running; the rest of the site does not need it.

```bash
docker compose up --build -d judge     # Labs builds tests on the judge
labs/run.sh                            # localhost:8091, against the database backend/run.sh uses
```

A published project is a problem at once, under the next free code, and marked unreviewed until
an operator approves it from its page; the problemset shows approved problems unless the reader
asks for all. Unpublishing withdraws a problem: it leaves the list and is no longer judged, but its
page and submissions stay, and publishing again brings it back under the same code.

## Run it as containers

Each part runs as its own service: Postgres, a one-off schema migration, the
API, and the web app in front of it. Only the web app is published; the API
and the database are reachable from the other containers and nowhere else.

```bash
docker compose up --build -d                   # localhost:3000
docker compose ps                              # each service and its health
docker compose logs -f api                     # one service's output
docker compose down                            # stop; `down -v` also drops the database
```

| service   | what it is                                              | port               |
|-----------|---------------------------------------------------------|--------------------|
| `db`      | Postgres 17, data in the `db` volume                    | inside only        |
| `migrate` | the API image running `alembic upgrade head`, then exit | -                  |
| `api`     | FastAPI under uvicorn; starts once `migrate` is done    | 8000, inside only  |
| `judge`   | runs solutions and setters' programs (`docs/judge`)     | `JUDGE_PORT` (8090), this machine only |
| `labs`    | keeps Labs' projects and builds them (`docs/labs`)      | `LABS_PORT` (8091), this machine only |
| `web`     | Next's standalone server, forwarding `/api` to `api`    | `WEB_PORT` (3000), this machine only |
| `caddy`   | HTTPS in front of `web`; with `--profile public` only   | 80 and 443         |

The containers have a database of their own, which starts empty. Set
`WEB_PORT=3200` to run them beside `./dev.sh`. The site's own commands run in
the API container:

```bash
docker compose run --rm api python -m app.cli operator HANDLE
docker compose exec db psql -U ancientoj       # the database
```

### On a server

A fifth service, `caddy`, serves the site over HTTPS on ports 80 and 443. It
fetches and renews the certificate itself and is only started with the
`public` profile. Point the domain's DNS at the server, then, next to
`compose.yaml`:

```bash
printf 'DOMAIN=%s\nSITE_ORIGINS=https://%s\nCOOKIE_SECURE=true\nPOSTGRES_PASSWORD=%s\n' \
  example.org example.org "$(openssl rand -hex 24)" > .env
docker compose --profile public up --build -d
```

The web app's own port is published on the server's loopback only, so the
site is reached through Caddy and nothing else. Update with `git pull` and the
same `up` command; back up with
`docker compose exec db pg_dump -U ancientoj ancientoj > backup.sql`.

## Test it

```bash
cd frontend && npm test                        # nothing else needs to be running
cd backend  && .venv/bin/pip install -r requirements-dev.txt \
            && .venv/bin/python -m pytest      # on a database of its own; needs `./db.sh start`
judge/test.sh                                  # in a container with its own cgroups; needs Docker
labs/test.sh                                   # in a container, against a Postgres of its own
```

## Pages

| Route              | What it is                                                             |
| ------------------ | ---------------------------------------------------------------------- |
| `/`                | Home — featured entries in full, five to a page                        |
| `/blog`            | Entry list; filters for author, sort; `?read=` opens entries |
| `/blog/new`        | Write an entry: Obsidian-style live Markdown (dimmed marks on the caret's line), toolbar, saved draft |
| `/blog/[code]/edit` | Change an entry of yours                                              |
| `/signin`, `/signup` | Into an account, and back to where you were                          |
| `/problemset`      | Every approved problem, or every one; `/problemset/[code]` is one, with an editor the judge answers |
| `/labs`            | Your problems in the making; `/labs/[id]` is one, in eight tabs        |
| `/edu`, `/orgs`    | Under construction, and so is everything below them; Orgs is out of the nav for now |
| `/profile`         | Your account: identity and entries                                     |
| `/profile/[handle]`| Anyone's profile, the same sections, read-only                         |
| `/inbox`           | Alerts: mentions, comments on your entries, replies to you             |
| `/inbox/messages`  | Your conversations; `/inbox/messages/[handle]` is one of them           |
| `/help`            | Guides for using the site, then for setting problems                   |
| `/help/[topic]`    | One guide                                                              |

Nothing a reader sees is kept in the frontend. `frontend/data/*.json` holds only how the site
works: its navigation, the help pages, and the judge's and Labs' vocabulary.

A page asks the API for what it shows and nothing more. A list carries an entry's opening words;
the entry itself is fetched when it is opened, and its comments when they are.

A new database starts empty: people sign up, and `app.cli testers` makes accounts to mention while
trying things out. `backend/seed/` holds the sample problems and their statements, which the API
loads, and the organisations, curriculum and people they name, waiting for their sections to be built. `npm run data:check` verifies that
every reference between those files resolves.

Entries and comments are written in Markdown and parsed by `frontend/lib/markdown.ts`.

### TBD in other phases

The screens for the sections under construction were built before there was a backend. They are kept
for the phases that will build those sections. No page uses them yet, and every such file opens with
`TBD in other phases`:

| Section    | Screens                                                        | Behind them                                    | Sample content, in `backend/seed/`    |
| ---------- | -------------------------------------------------------------- | ---------------------------------------------- | ------------------------------------- |
| Edu        | `components/Edu*`, `ArticleRow`                                | `lib/content/edu`                              | `edu.json`                            |
| Orgs       | `components/Org*`, `NewOrg`, `JoinControl`                     | `lib/content/orgs`, `lib/orgs`                 | `orgs.json`                           |

    grep -rl "TBD in other phases" frontend

## Design

Quiet brutalism: the structure stays visible — a hairline grid, mono metadata,
gutter labels, square corners — but nothing shouts. No oversized caps, no drop
shadows, no inverted rows. Archivo for text, a serif (Instrument Serif) for the
wordmark, Space Mono for metadata, one accent (`#ff3b00`) used only for state. Rows mark hover with a 2px accent edge and a faint tint.
Light and dark are an ink/paper swap on `data-theme`, cross-faded; the toggle
is a single icon whose sun and moon rotate and scale past each other. The shell
is full-bleed — the grid runs edge to edge, with `--gut` doing the breathing.

The mark is a binary tree filling a delta silhouette, an algorithm structure
that also reads as the "A" in AncientOJ, set against a serif wordmark. It lives
in `components/Logo.tsx` and `app/icon.svg`.

Pages carry no headers: the nav says where you are, so a page opens straight
on its content. Blocks are separated by full-width section bands, and nothing
on the home page appears twice.

Labs (`/labs`, `frontend/components/labs/`) is where a problem is written. The
shelf holds your projects and those you are credited on; a project is eight tabs,
saved to the labs service as you type:

| Tab | What it holds |
| --- | --- |
| Overview | title, tags, source, difficulty, organisation, limits, and who is credited |
| Statement | statement, input and output format, notes — written in markdown or in LaTeX, previewed beside the text |
| Constraints | a range per quantity, plus sums over all test cases |
| Solution | the reference solution, which answers every test |
| Tests | samples, tests typed in and tests a script prints, each built on the judge |
| Checker | one of the shipped checkers, or a custom one in any of the four languages |
| Input validation | the validator every test's input must pass |
| Files | the pictures the statement places, named by the reference that places them |

The browser checks what it can as it is typed (`frontend/lib/labs/`): the
constraints for contradictions, the statement for pictures it places and does not
have. The rest runs where it will be judged: the labs service (`labs/`, `docs/labs/`)
wraps each program in a harness that reads the input for it, generates the tests
on the judge, validates them, answers them with the reference solution and judges
that solution with the checker. A project whose tests all build is ready to
publish, and the owner publishes it from its own dialog.

UI primitives are in `frontend/components/ui/`: `SectionBar`/`Block`,
`Feed`/`FeedRow`/`FeedRowExpandable`/`FeedRowPanel`, `Disclosure`, `RichText`,
`Art`, `Tags`, `DefList`, `Avatar`, `ProfileCard`, `Votes`, `Comments`,
`CollapseButton`, `PostBody`, `Pagination`, `Going`, `TextButton`, and `FilterBar`
(with `BarButton`, `Segmented`, `SelectField`, `TagPicker`, `useTagFilter`).
Pages compose those; nothing re-implements a row, a filter, a button or an
expand. Every animated expand on the site is `Disclosure`, and every control in
a filter bar is `BarButton`, so heights and timings match by construction. Filters are one line: tags sit behind a
popover that also holds the any/every switch. Tags render as plain dim mono
text, not pills.
