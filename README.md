# AncientOJ

An online judge and an open archive of algorithmic knowledge, in one place.
Problems, the editorials that explain them, and the arguments behind both.

The frontend is complete and self-contained: it reads `frontend/data/*.json` and
answers its own judge calls locally. Point `NEXT_PUBLIC_API_URL` at the backend
and the same call sites talk to it instead — `frontend/lib/judge.ts` is the only
file that knows the difference.

```
frontend/   Next.js 16 · App Router · TypeScript
backend/    FastAPI — the judge and the archive
```

## Run it

```bash
./dev.sh              # both halves
```

or separately:

```bash
cd frontend && npm install && npm run dev      # localhost:3000
cd backend  && python3 -m venv .venv \
            && .venv/bin/pip install -r requirements.txt \
            && .venv/bin/uvicorn app.main:app --reload --port 8000
```

## Pages

| Route              | What it is                                                             |
| ------------------ | ---------------------------------------------------------------------- |
| `/`                | Home — featured entries in full, five to a page                        |
| `/problemset`      | Problem list; filters for difficulty, org, author, tags (any/all)      |
| `/labs`            | Projects. One holds a problem: overview, statement, constraints, input format, samples, tests, checker |
| `/blog`            | Entry list; filters for author, sort; `?read=` opens entries |
| `/blog/new`        | Write an entry: Obsidian-style live Markdown (dimmed marks on the caret's line), toolbar, saved draft |
| `/edu`             | The curriculum: 11 categories, 127 sections, 576 entries in order      |
| `/edu/[slug]`      | One entry: notes where they exist, prerequisites, problems, what is next |
| `/orgs`            | Organisation directory; join, ask to join, or join by invite code      |
| `/orgs/new`        | File an organisation; slug and invite code derive from the name        |
| `/orgs/[slug]`     | One organisation: how you get in, who runs it, what it has published   |
| `/profile`         | Your account: identity, organisations, entries, problems, submissions  |
| `/profile/[handle]`| Anyone's profile, the same sections, read-only                         |
| `/help`            | Guides for using the site, then for setting problems                   |
| `/help/[topic]`    | One guide                                                              |

Sample content lives in `frontend/data/*.json` (`people.json`, `posts.json`,
`problems.json`, `statements.json`, `profile.json`, `site.json`, `edu.json`,
`orgs.json`, `judge.json`, `labs.json`) and is typed and re-exported by
`frontend/lib/content.ts`. Nothing sample-shaped lives in a component.
Those JSON files are the single source of truth; when the API exists, only that
one module changes.

Every fact is written once and referenced by id: an author is a handle in
`people.json`, an organisation is a slug in `orgs.json`, a problem is a code in
`problems.json`. Nothing stores a second copy of a name or a title.
`npm run data:check` verifies that every one of those references resolves, that
every problem has a statement, samples, constraints and a named checker, and
that no id is used twice.

The curriculum in `edu.json` is a real one — eleven categories, a hundred and
twenty seven sections, five hundred and seventy six entries in the order they are
learned, each with the number of people who have worked through it. Twenty eight
of them carry the archive's own notes; the rest say plainly that nobody has
written them yet.

The sample archive reads like a working judge seven rounds in: 69 problems from
AncientOJ Rounds #1–#7 and from the organisations' own sets (a Winter Cup, a
weekly ladder, CS 201 labs, a company hiring sprint, an ICPC camp), written in
the multi-test style of Codeforces. Every sample output was produced by running
a reference solution, not typed by hand, so the samples can be trusted when
testing the judge. Each statement carries an `origin` (the round and letter, or
the set it came from), and the problem page prints it under **Source**.

Posts carry a small block model (paragraphs, headings, code, quotes, lists,
figures) with inline spans for bold, italic, code, highlight, links and
@mentions, plus up/down vote counts and threaded comments. Comments use the same
block model, so both are written in Markdown and parsed by `lib/markdown.ts`. The 30 sample entries are what such a site
accumulates: round announcements and editorials with hints, tutorials, help
threads, a rating explainer, an outage postmortem. Their comment threads come
from 38 people with their own voices, and some comments are downvoted.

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
shelf holds projects; a project is eight subtabs, each saved as you type:

| Tab | What it holds |
| --- | --- |
| Overview | title, tags, source, difficulty, organisation, time and memory limits |
| Statement | statement, input and output format, notes — written in markdown or in LaTeX, previewed beside the text |
| Files | the pictures the statement places, dropped in and named by the reference that places them |
| Constraints | the constraint builder: a range per quantity, plus sums over all test cases |
| Input format | the file line by line, each line showing the constraints that govern it |
| Samples | the worked examples, checked against the format as they are typed |
| Tests | the generator, the test plan, and the generator program for the judge |
| Checker | one of the shipped checkers, or a custom one in any of the four languages |

Notation is typeset rather than approximated. `frontend/lib/math.ts` parses the
LaTeX a statement actually uses into a tree, and `components/ui/Math.tsx` sets it
with real fractions, real scripts, radicals and big operators that take their
limits above and below on their own line — no dependency, and the source doubles
as the accessible label. A statement is written in markdown (`lib/markdown.ts`)
or in LaTeX (`lib/latex.ts`); both end as the same blocks, so the preview, the
published page and the word count are written once.

The tools in `frontend/lib/labs.ts` run for real, in the browser: the
**constraint verifier** reads the declared ranges and reports contradictions; the
**input format** is a line-by-line description that both the **validator** and the
**generator** read; the validator parses a test file against it and says which
line broke which bound; the generator draws reproducible files from a seed and a
shape, honouring the sums over all test cases; the **checker** compares an answer
with the expected one, byte for byte, token by token, within an epsilon, or not
at all when a custom checker is declared. `frontend/lib/markdown.ts` is the
markdown and LaTeX subset the statement previews through — no dependency, and
nothing it does not understand is dropped.

Generator and checker *programs* are kept with the project: the generator builds
the full-size files, the checker has the last word on every answer.

UI primitives are in `frontend/components/ui/`: `SectionBar`/`Block`,
`Feed`/`FeedRow`/`FeedRowExpandable`/`FeedRowPanel`, `Disclosure`, `RichText`,
`Art`, `Tags`, `DefList`, `Avatar`, `ProfileCard`, `Votes`, `Comments`,
`CollapseButton`, `PostBody`, `Pagination`, `Construction`, and `FilterBar`
(with `BarButton`, `Segmented`, `SelectField`, `TagPicker`, `useTagFilter`).
Pages compose those; nothing re-implements a row, a filter, a button or an
expand. Every animated expand on the site is `Disclosure`, and every control in
a filter bar is `BarButton`, so heights and timings match by construction. Filters are one line: tags sit behind a
popover that also holds the any/every switch. Tags render as plain dim mono
text, not pills.
