# AncientOJ

An online judge and an open archive of algorithmic knowledge, in one place.
Problems, the editorials that explain them, and the arguments behind both.

AncientOJ is a site on the web, and this repository is its source. It is open so
the people who use it can improve it. It is not a product to install and host
yourself. Nothing here is packaged for that, and nothing will be. What is merged
into `main` is what the site runs.

## How the site changes

1. **An issue says what is wrong or missing.** Anyone can open one: a bug you
   hit on the site, a problem statement that is unclear, a feature you want.
2. **A pull request fixes it.** Fork, branch from `main`, make the change, and
   open the PR against `main` with the issue it closes.
3. **It is reviewed and merged.** Once it is merged, the change goes live on the
   site.

Planned: CI checks every pull request with the tests below, and a merge to
`main` deploys the site on its own, so a merged change is live within minutes.
Until that lands, the maintainer deploys `main` by hand after a merge.

What is still to build is in [`TODO.md`](TODO.md). Each item there is a good
first issue for someone.

## Contributing

- **Work in the running stack.** The whole site runs on your machine with one
  command (below), against its own database. Try your change there before you
  open the PR.
- **Tests come with the change.** Add a test for any new behaviour, and only one
  that no other test already covers. Every suite below must pass.
- **Build from the site's own pieces.** Every control comes from
  `frontend/components/ui/`. If none fits, add a primitive there instead of a
  one-off look-alike. A switch between views or options is `Segmented`, in a
  `FilterBar` or a `Field`.
- **Write commit messages as plain sentences** about what the site now does.
- **Security holes go to the maintainer privately**, never in a public issue.
  The site is live, so a public report is an open door until it is fixed.

## Working on it

Everything runs as containers, against one database:

```bash
docker compose up --build -d                   # the site at localhost:3000
docker compose ps                              # each service and its health
docker compose logs -f api                     # one service's output
docker compose down                            # stop; `down -v` also drops the database
```

Set `WEB_PORT` to serve the site on another port. [`.env.example`](.env.example)
lists every setting compose reads. None is needed to work on the site.

| service   | what it is                                              | port               |
|-----------|---------------------------------------------------------|--------------------|
| `db`      | Postgres 17, data in the `db` volume                    | inside only        |
| `migrate` | the API image running `alembic upgrade head` and loading the problemset, then exiting | -  |
| `api`     | FastAPI under uvicorn; starts once `migrate` is done    | 8000, inside only  |
| `judge`   | runs solutions and setters' programs (`docs/judge`)     | `JUDGE_PORT` (8090), this machine only |
| `labs`    | keeps Labs' projects and builds them (`docs/labs`)      | `LABS_PORT` (8091), this machine only |
| `web`     | Next's standalone server, forwarding `/api` to `api`    | `WEB_PORT` (3000), this machine only |
| `caddy`   | the live site's HTTPS front, started with `--profile public` | 80 and 443    |

The `db` volume holds the site's only database, made in the C collation the
handle index relies on. It starts empty, `migrate` loads the problemset into it
on every `up`, and `down` keeps it. A new database has no accounts: sign up, and
make yourself an operator to approve problems and feature entries. The site's own
commands run in the API container (`backend/README.md` lists them all):

```bash
docker compose exec api python -m app.cli operator HANDLE
docker compose exec api python -m app.cli testers   # accounts to mention while trying things out
docker compose exec db psql -U ancientoj           # the database
```

To judge, sign in, open a problem under `/problemset`, press **solve**, then
**run samples** or **submit**. To try the judge on its own:

```bash
python3 judge/try.py                   # every example, test by test
python3 judge/try.py my.cpp            # one file, against judge/examples/sum
```

## Test it

```bash
cd frontend && npm test                        # nothing else needs to be running
cd frontend && npx tsc --noEmit && npm run lint && npm run data:check
backend/test.sh                                # against a throwaway Postgres in Docker
judge/test.sh                                  # in a container with its own cgroups; needs Docker
labs/test.sh                                   # in a container, against a Postgres of its own
backend/test-workflow.sh                       # the API through a real Labs and judge, all disposable
```

## How it fits together

```
frontend/   Next.js 16 · App Router · TypeScript
backend/    FastAPI · Postgres — accounts, the blog, profiles, problems, submissions
judge/      Rust · Docker — runs solutions against tests, under time and memory limits
labs/       Rust · Postgres — Labs' projects: kept, built on the judge, packaged to publish
docs/       the plan each part was built from: requirements, design, stories
```

The blog, profiles, the inbox, the problemset and Labs are built: the API keeps
them and the site shows them. Edu and organisations are under construction.

The browser talks to the site alone. Next forwards `/api/*` to the API, and the
API calls the judge (`JUDGE_URL`) and Labs (`LABS_URL`, vouching for the member
with `LABS_KEY`). Neither the judge nor Labs is reachable from outside.

**The judge** (`judge/`, `docs/judge/`) runs only as a container, because it needs
Linux cgroups. The API sends it every run and submission. A submission is judged
on every test its problem has, and it keeps what the code printed on each test.
The test itself is read from the problem when a case is opened.

**Labs** (`labs/`, `docs/labs/`) keeps projects in a `labs` schema of the same
database and runs setters' programs on the judge. Publishing a project makes it a
problem at once, under the next free code, marked unreviewed until an operator
approves it. The problemset shows approved problems unless the reader asks for
all. Unpublishing withdraws a problem: it leaves the list and is no longer
judged, but its page and submissions stay, and publishing again brings it back
under the same code.

### Pages

| Route              | What it is                                                             |
| ------------------ | ---------------------------------------------------------------------- |
| `/`                | Home: featured entries in full, five to a page                         |
| `/blog`            | Entry list; filters for author, sort; `?read=` opens entries           |
| `/blog/new`        | Write an entry: live Markdown with maths, a toolbar, a saved draft     |
| `/blog/[code]/edit` | Change an entry of yours                                              |
| `/signin`, `/signup` | Into an account, and back to where you were                          |
| `/problemset`      | Every approved problem, or every one; `/problemset/[code]` is one, with an editor the judge answers |
| `/labs`            | Your problems in the making; `/labs?project=ID` opens one, in seven tabs |
| `/edu`, `/orgs`    | Under construction, and so is everything below them; Orgs is out of the nav for now |
| `/profile`         | Your account: identity, entries and submissions                        |
| `/profile/[handle]`| Anyone's profile, the same sections, read-only                         |
| `/inbox`           | Alerts: mentions, comments on your entries, replies to you             |
| `/inbox/messages`  | Your conversations; `/inbox/messages/[handle]` is one of them          |
| `/help`            | Guides for using the site, then for setting problems                   |
| `/help/[topic]`    | One guide                                                              |

`/setter` is an old address for Labs and redirects there.

Nothing a reader sees is kept in the frontend. `frontend/data/*.json` holds only
how the site works: its navigation, the help pages, and the judge's and Labs'
vocabulary. A page asks the API for what it shows and nothing more. A list
carries an entry's opening words; the entry itself is fetched when it is opened,
and its comments when they are.

`backend/seed/` holds the problemset the API loads (AOJ-P002 with its statement,
and tests `backend/app/services/testgen.py` makes for it) and the organisations,
curriculum and people the sections still to be built will need.
`npm run data:check` verifies that every reference between those files resolves.

Entries, comments and problem statements are written in Markdown, with maths
between `$` signs, and parsed by `frontend/lib/markdown.ts`.

### Labs

Labs (`/labs`, `frontend/components/labs/`) is where a problem is written. The
shelf holds your projects and those you are credited on. A project has seven
tabs, saved to the labs service as you type:

| Tab | What it holds |
| --- | --- |
| Overview | title, source (AncientOJ unless set elsewhere first), limits, and the co-authors credited |
| Statement | statement, input and output format, notes: each in the blog's Markdown editor, maths between `$` signs |
| Constraints | a range per quantity, plus sums over all test cases |
| Solution | the reference solution, which answers every test |
| Tests | samples, tests typed in and tests a script prints, each built on the judge |
| Checker | tokens, yes or no, or reals within a tolerance; or a custom one in any of the four languages |
| Files | the pictures the statement places, named by the reference that places them |

The browser checks what it can as it is typed (`frontend/lib/labs/`): the
constraints for contradictions, the statement for pictures it places and does
not have. The rest runs where it will be judged. The labs service wraps each
program in a harness that reads the input for it, generates the tests on the
judge, answers them with the reference solution, and judges that solution with
the checker. A project whose tests all build is ready, and the owner publishes it
from its own dialog. A published problem starts unrated and untagged: the setter
does not rate their own problem, and rating and tagging on the problemset is still
to build. Input validation is switched off for now; its code is kept to come back.

### TBD in other phases

The screens for the sections under construction were built before there was a
backend. They are kept for the phases that will build those sections. No page
uses them yet, and every such file opens with `TBD in other phases`:

| Section    | Screens                                                        | Behind them                                    | Sample content, in `backend/seed/`    |
| ---------- | -------------------------------------------------------------- | ---------------------------------------------- | ------------------------------------- |
| Edu        | `components/Edu*`, `ArticleRow`                                | `lib/content/edu`                              | `edu.json`                            |
| Orgs       | `components/Org*`, `NewOrg`, `JoinControl`                     | `lib/content/orgs`, `lib/orgs`                 | `orgs.json`                           |

    grep -rl "TBD in other phases" frontend

## Design

Quiet brutalism: the structure stays visible (a hairline grid, mono metadata,
gutter labels, square corners), but nothing shouts. No oversized caps, no drop
shadows, no inverted rows. Archivo for text, a serif (Instrument Serif) for the
wordmark, Space Mono for metadata, one accent (`#ff3b00`) used only for state.
Rows mark hover with a 2px accent edge and a faint tint. Light and dark are an
ink/paper swap on `data-theme`, cross-faded; the toggle is a single icon whose
sun and moon rotate and scale past each other. The shell is full-bleed: the grid
runs edge to edge, with `--gut` doing the breathing.

The mark is a binary tree filling a delta silhouette, an algorithm structure
that also reads as the "A" in AncientOJ, set against a serif wordmark. It lives
in `components/Logo.tsx` and `app/icon.svg`.

Pages carry no headers: the nav says where you are, so a page opens straight on
its content. Blocks are separated by full-width section bands, and nothing on
the home page appears twice.

UI primitives are in `frontend/components/ui/` and exported from its `index.ts`.
They include:

- **Layout:** `SectionBar`/`Block`, `PageBar`/`SubBar`, `SplitPane`, `Disclosure`, `Dialog`, `Popover`.
- **Lists:** `Feed`/`FeedRow`/`FeedRowExpandable`/`FeedRowPanel`, `Pagination`, `DefList`, `Tags`, `CollapseButton`, `AddRow`.
- **Filtering and choosing:** `FilterBar`/`Field` (with `BarButton`, `Segmented`, `SelectField`, `SearchField`, `TagPicker`, `useTagFilter`), `Menu`.
- **Forms:** `FormRow`/`FormGrid` with `TextField`, `TextArea`, `NumberField`, `PasswordField`, and `MemberPicker` for crediting members.
- **Writing:** `MarkdownEditor`, `Composer`, `CodeEditor`, `RichText`, `Math`, `Art`.
- **People:** `Avatar`, `ProfileCard`, `UserLink`, `Votes`, `Comments`, `PostBody`.
- **Feedback:** `Going`, `Loading`, `ErrorBox`, `toast`, `TextButton`, `ConfirmButton`.

Pages compose those; nothing re-implements a row, a filter, a button or an
expand. Every animated expand on the site is `Disclosure`, and every control in
a filter bar is `BarButton`, so heights and timings match by construction.
Filters are one line: tags sit behind a popover that also holds the any/every
switch. Tags render as plain dim mono text, not pills.

## Licence

MIT, as the site's footer says: see [`LICENSE`](LICENSE).
