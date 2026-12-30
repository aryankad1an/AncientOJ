# AncientOJ

AncientOJ is an online judge and an open archive of algorithms. It holds
problems, the editorials that explain them, and the arguments behind both.

This repository is the source of the live site. We keep it open so the people
who use the site can fix and improve it. You can't install it as a product and
host your own copy, and we don't plan to package it for that. The site runs
whatever we merge into `main`.

## How a change reaches the site

1. Someone opens an issue. It can be a bug you hit on the site, a problem
   statement that reads badly, or a feature you want. Anyone can open one.
2. You send a pull request that fixes it. Fork the repository, branch from
   `main`, make the change, and open the PR against `main`. Name the issue it
   closes.
3. A maintainer reviews it and merges it. The change then goes live on the site.

Every pull request runs the tests below by itself (`.github/workflows/tests.yml`).
We plan to have a merge to `main` deploy the site by itself too. Until then, the
maintainer deploys `main` by hand after each merge.

## Before you open a pull request

- Try your change on the running stack. One command runs the whole site on your
  machine, with its own database (see below).
- Add a test for any new behaviour. Add only tests that no other test already
  covers, and make sure every suite below passes.
- Build every control from `frontend/components/ui/`. If nothing there fits,
  add a primitive there. Don't make a one-off look-alike. A switch between views
  or options is always `Segmented`, inside a `FilterBar` or a `Field`.
- Write each commit message as a plain sentence about what the site now does.
- **Report security holes to the maintainer privately**, never in a public
  issue. The site is live, so a public report stays an open door until we fix it.

## Run the site on your machine

Everything runs as containers, against one database:

```bash
docker compose up --build -d                   # the site at localhost:3000
docker compose ps                              # each service and its health
docker compose logs -f api                     # one service's output
docker compose down                            # stop; `down -v` also drops the database
```

Set `WEB_PORT` to serve the site on another port. [`.env.example`](.env.example)
lists every setting that compose reads. You need none of them to work on the site.

| service   | what it is                                              | port               |
|-----------|---------------------------------------------------------|--------------------|
| `db`      | Postgres 17, data in the `db` volume                    | inside only        |
| `migrate` | the API image running `alembic upgrade head` and loading the problemset, then exiting | -  |
| `api`     | FastAPI under uvicorn; starts once `migrate` is done    | 8000, inside only  |
| `judge`   | runs solutions and setters' programs (`docs/judge`)     | `JUDGE_PORT` (8090), this machine only |
| `labs`    | keeps Labs' projects and builds them (`docs/labs`)      | `LABS_PORT` (8091), this machine only |
| `web`     | Next's standalone server, forwarding `/api` to `api`    | `WEB_PORT` (3000), this machine only |
| `caddy`   | the live site's HTTPS front, started with `--profile public` | 80 and 443    |

The `db` volume holds the site's only database. Postgres makes it in the C
collation, which the handle index needs. The database starts empty, `migrate`
loads the problemset into it on every `up`, and `down` keeps it.

A new database has no accounts. Sign up, then make yourself an operator, so you
can approve problems and feature entries. The site's own commands run in the
API container, and `backend/README.md` lists them all:

```bash
docker compose exec api python -m app.cli operator HANDLE
docker compose exec api python -m app.cli testers   # accounts to mention while trying things out
docker compose exec db psql -U ancientoj           # the database
```

To judge a solution, sign in and open a problem under `/problemset`. Press
**solve**, then **run samples** or **submit**. To try the judge on its own:

```bash
python3 judge/try.py                   # every example, test by test
python3 judge/try.py my.cpp            # one file, against judge/examples/sum
```

## Run the tests

```bash
(cd frontend && npm test)                      # nothing else needs to be running
(cd frontend && npx tsc --noEmit && npm run lint && npm run data:check)
backend/test.sh                                # against a throwaway Postgres in Docker
judge/test.sh                                  # in a container with its own cgroups; needs Docker
labs/test.sh                                   # in a container, against a Postgres of its own
backend/test-workflow.sh                       # the API with a real judge and Labs, together
e2e/test.sh                                    # the whole site, built and started from compose.yaml
```

## How the parts fit

```
frontend/   Next.js 16 · App Router · TypeScript
backend/    FastAPI · GraphQL · Postgres — accounts, the blog, profiles, problems, submissions
judge/      Rust · Docker — runs solutions against tests, under time and memory limits
labs/       Rust · Postgres — Labs' projects: kept, built on the judge, packaged to publish
docs/       the plan each part was built from: requirements, design, stories
```

The blog, profiles, the inbox, the problemset and Labs all work: the API keeps
their data and the site shows it. Edu and organisations are still under
construction.

### GraphQL

The browser posts queries and mutations to `/api/graphql`. Next forwards them
to FastAPI at `/graphql`. Server-rendered pages call that endpoint directly.
Both use the [same client](frontend/lib/graphql/client.ts) and the same session
cookie. The API calls the judge at `JUDGE_URL` and Labs at `LABS_URL`, vouching
for the member with `LABS_KEY`.

The [schema](backend/app/graph/schema.graphql) defines what you can ask for.
Use [named queries](frontend/lib/graphql/queries.graphql) to pick just the
fields a screen needs. For example, the blog gets its page and up to five
linked entries in one request. The inbox checks the session as it reads your
alerts. Images and downloadable tests keep direct URLs. The API returns the
links to a test only while the original is available.

After editing the schema or a query, regenerate the TypeScript documents and
variable types. Run these commands from the repository root after
`backend/test.sh` has set up the Python environment.

```bash
backend/.venv/bin/python backend/scripts/generate_graphql.py
backend/.venv/bin/python backend/scripts/generate_graphql.py --check
```

Commit the [generated file](frontend/lib/graphql/documents.ts) with the change.
The [GraphQL guide](docs/graphql.md) covers requests, errors and limits.

### Judging and publishing

The judge (`judge/`, `docs/judge/`) runs only as a container, because it needs
Linux cgroups. The API sends it every run and every submission. The judge runs a
submission on every test its problem has. The submission keeps what the code
printed on each test. When you open a case, the API reads that test from the
problem.

Labs (`labs/`, `docs/labs/`) keeps projects in a `labs` schema of the same
database, and runs setters' programs on the judge. Publishing a project makes it
a problem, under the next free code. It is in the problemset once an operator
approves it. Until then only its setters and the operators see it.

Publishing an approved problem again makes a new version of it, which waits for
an operator too. The problemset keeps the approved version until then, and the
judge goes on judging it. Its setters and the operators can open either version
on the problem's page.

The list marks the problems you solved and the ones you tried, and finds one by
its title or code. A problem's page lists the entries that link to it. Its tags
stay hidden until you ask for them, since they can give the idea away.

Unpublishing withdraws a problem from the list, and the judge stops judging it.
Its page and its submissions stay. If you publish it again, it comes back under
the same code.

### Pages

| Route              | What it is                                                             |
| ------------------ | ---------------------------------------------------------------------- |
| `/`                | Home: featured entries in full, five to a page                         |
| `/blog`            | Entry list; filters for author, sort; `?read=` opens entries           |
| `/blog/new`        | Write an entry: live Markdown with maths, a toolbar, a saved draft     |
| `/blog/[code]/edit` | Change an entry of yours                                              |
| `/signin`, `/signup` | Into an account, and back to where you were                          |
| `/problemset`      | Every approved problem; `/problemset/[code]` is one, with an editor the judge answers, and `?version=waiting` is the version of it that waits for approval |
| `/labs`            | Your problems in the making; `/labs?project=ID` opens one, in seven tabs |
| `/edu`, `/orgs`    | Under construction, and so is everything below them; Orgs is out of the nav for now |
| `/profile`         | Your account: identity, submissions, problems and entries                     |
| `/profile/[handle]`| Anyone's profile, the same sections, read-only                         |
| `/inbox`           | Alerts: mentions, comments on your entries, replies to you             |
| `/inbox/approvals` | For operators: the problems that wait for approval, to read and approve  |
| `/inbox/messages`  | Your conversations; `/inbox/messages/[handle]` is one of them          |
| `/help`            | Guides for using the site, then for setting problems                   |
| `/status`          | Whether the site, the judge and Labs are up                            |
| `/help/[topic]`    | One guide                                                              |

`/setter` is an old address for Labs, and it redirects there.

Every page works in a window of 292 × 271 CSS px or larger. In a smaller one
the site says so and offers safe mode, which shows it at the nearest size that
works, shrunk to fit. `frontend/lib/window.ts` holds the size and how it was
found; measure again after changing what is pinned or how a page narrows.

The frontend keeps nothing a reader sees. `frontend/data/*.json` only holds how
the site works: its navigation, the help pages, and the judge's and Labs'
vocabulary. A page asks the API for what it shows and nothing more. A list
carries each entry's opening words. The page fetches the entry when you open it,
and its comments when you open those.

`backend/seed/` holds the problemset that the API loads. Today that is AOJ-P002,
with its statement. Its solution, and the inputs and scripts its hidden tests are
made from, are in `backend/app/setters/`.
The seed also holds the organisations, the curriculum and the people that the
sections still to come will need. `npm run data:check` checks that every
reference between those files resolves.

You write entries, comments and problem statements in Markdown, with maths
between `$` signs. `frontend/lib/markdown.ts` parses all of them.

### Labs

Labs (`/labs`, `frontend/components/labs/`) is where you write a problem. The
project list includes work you own and work you help write. Search by name,
filter by publication status or sort by recent edits. Your filters stay in the
address when you open a project and return to the list.

The section list shows which parts are ready. While something is left to
fix, a mark on the project's bar counts the errors. A second one counts the
warnings, which are about optional parts and don't stop you publishing. Open
either and select a line to go to the section or test it is about. Switch between **Edit**
and **Preview** to see the problem as a reader would.

Labs keeps your edits in the browser as you type, and sends them to the project
when you press **save** or Ctrl+S. Co-authors can work on a project at the same
time: what each of them saves is put together, and where two of them changed
the same thing the page asks whose to keep.

| Section | What it holds |
| --- | --- |
| Overview | title, source (AncientOJ unless set elsewhere first), limits, and the co-authors credited |
| Statement | statement, input format (with how big each number can be), output format, notes: each in the blog's Markdown editor, maths between `$` signs, pictures chosen, pasted or dropped |
| Solution | the reference solution, which answers every test |
| Tests | samples, tests typed in and tests a script prints, each built on the judge |
| Validator | optional: a function that reads a test and returns whether it is valid, run on every test |
| Checker | tokens, or reals within a tolerance; or a custom one in any of the four languages, reading the output and the input, or the answer too |
| Files | the pictures the statement places, named by the reference that places them |

Test scripts, validators and checkers can start from a template, in any of the four
languages. The default ones are in `frontend/data/library.json`, which the
editors' "templates" menu and the help pages both read. An account also keeps up
to 30 of its own, for all its projects.

The labs service checks the project each time it is saved. It looks for missing
text, a missing sample, empty tests, and pictures the statement places but
doesn't have. Everything else runs where the problem will be judged.

The labs service wraps each program in a harness that reads its input. It
generates the tests on the judge, checks them with the validator if there is one,
and answers them with the reference solution.
Then it judges that solution with the checker. While a build runs, Labs polls
for progress without fetching the test files on each update. When the build
finishes, it loads the full report. Once all publication checks pass, the
owner can publish the problem.

A published problem starts unrated and untagged, since setters don't rate their
own problems. An operator sets how hard it is, and its tags, from its page.
Declaring the input format line by line is switched off for now, and we kept its
code so it can come back.

### Screens kept for later

We built the screens for Edu and organisations before the site had a backend.
We keep them for the phases that will finish those sections. No page uses them
yet, and each such file opens with `TBD in other phases`:

| Section    | Screens                                                        | Behind them                                    | Sample content, in `backend/seed/`    |
| ---------- | -------------------------------------------------------------- | ---------------------------------------------- | ------------------------------------- |
| Edu        | `components/Edu*`, `ArticleRow`                                | `lib/content/edu`                              | `edu.json`                            |
| Orgs       | `components/Org*`, `NewOrg`, `JoinControl`                     | `lib/content/orgs`, `lib/orgs`                 | `orgs.json`                           |

    grep -rl "TBD in other phases" frontend

## Design

The style is quiet brutalism. The structure stays visible, with a hairline
grid, mono metadata, gutter labels and square corners, but nothing shouts. There
are no oversized caps, no drop shadows and no inverted rows.

Text is set in Archivo, the wordmark in a serif (Instrument Serif), and metadata
in Space Mono. One accent, `#ff3b00`, marks state and nothing else. A row marks
hover with a 2px accent edge and a faint tint.

Light and dark swap ink and paper on `data-theme`, with a cross-fade. The toggle
is one icon, and its sun and moon rotate and scale past each other. The shell is
full-bleed: the grid runs edge to edge, and `--gut` gives it room.

The mark is a binary tree inside a delta shape. It is an algorithm's structure,
and it also reads as the "A" in AncientOJ. It sits beside a serif wordmark, in
`components/Logo.tsx` and `app/icon.svg`.

Most pages have no header. The nav says where you are, so each opens straight on
its content. The three that list what members make (the problemset, the blog and
Labs) have a low one, `PageHead`, as high on each: the page's name, across from
it what can be started there if anything, and a grid of its own drawn behind
them. Full-width section bands separate the blocks, and nothing on the home page
appears twice.

The drawings are procedural, in WebGL (`frontend/lib/backdrop/`). A page's head
has a bare grid that is still until the pointer is on it, and is of another
stuff on each: on the problemset ripples go from square to square, on the blog it
is a sheet pushed up from below, and in Labs every line is a string that can be
plucked (`waves.ts` has the physics). It comes to rest by itself, and then asks
for no frames. A section not built yet has slabs that rise and sink, clear of the
words, and wait while they are out of sight. All are one still picture for a
reader who asked for less motion. When the size changes they fade, and are drawn
anew once it has settled.

The UI primitives live in `frontend/components/ui/`, and its `index.ts` exports
them. They include:

- Layout: `PageHead`, `Backdrop`, `SectionBar`/`Block`, `PageBar`/`SubBar`, `SplitPane`, `Disclosure`, `Popover`, `Busy`.
- Lists: `Feed`/`FeedRow`/`FeedRowExpandable`/`FeedRowPanel`, `Pagination`, `DefList`, `Tags`, `CollapseButton`, `AddRow`.
- Filtering and choosing: `FilterBar`/`Field` (with `BarButton`, `Segmented`, `SelectField`, `SearchField`, `TagPicker`, `useTagFilter`), `Menu`.
- Forms: `FormRow`/`FormGrid` with `TextField`, `TextArea`, `NumberField`, `PasswordField`, `EditableText`, and `MemberPicker` for crediting members.
- Writing: `MarkdownEditor`, `Composer`, `CodeEditor`, `RichText`, `Math`, `Art`.
- People: `Avatar`, `ProfileCard`, `UserLink`, `Votes`, `Comments`, `PostBody`.
- Feedback: `Going`, `Loading`, `ErrorBox`, `toast`, `TextButton`, `ConfirmButton`.

Pages build from those, and none re-implements a row, a filter, a button or an
expand. Every animated expand on the site is `Disclosure`. Every control in a
filter bar is `BarButton`, so heights and timings always match.

Each filter bar fits on one line. Tags sit behind a popover, which also holds
the any/every switch. Tags show as plain dim mono text, not pills.

## Licence

AncientOJ is MIT-licensed, as the site's footer says. See [`LICENSE`](LICENSE).
