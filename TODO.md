# TODO — pending additions

From running both halves (`web` :3000, `api` :8000) and going through every
route on 2026-10-13. `tsc`, `eslint` and `npm run data:check` are all clean, the
console is free of errors, and nothing scrolls sideways at 375px. What's listed
below is work that hasn't been built yet, not things that are broken.

New features should go through the pipeline (`/pm` → `/architect` → `/ux` →
`/lead` → `/dev`) in `docs/<slug>/`. Each item suggests a slug.

## P0 — the backend is an empty shell

The frontend is finished against local stand-ins. Right now the API is only
`GET /health` (`backend/app/main.py`, 8 lines). `api/`, `core/`, `models/` and
`services/` are empty.

- [ ] **Real judge** (`judge-service`). `POST /run` and `POST /submissions`, using
  the shapes `frontend/lib/judge.ts` already defines (`RunRequest`, `RunResult`,
  `Submission`). Today the verdict is a hash of the source text: the empty C++
  template got **WA on test 3 of 3** on P001. That needs a sandbox, a queue,
  time/memory/output limits (the outage post promises a 64 MB pipe and a
  per-run tmpfs) and checker execution (exact, token, epsilon, custom).
- [ ] **Persistence and content API** (`archive-api`). Problems, statements,
  posts, comments, orgs, people and edu are read from `frontend/data/*.json`.
  Move them into a database and serve them, and swap `lib/content` over (the
  README says that module is the only thing that changes).
- [ ] **Accounts and auth** (`accounts`). There's no sign-in. Everything is
  written as the hard-coded `ACCOUNT` (`aryan`). That covers comments, entries,
  org joins, profile edits and Labs authorship.
- [ ] **Run the frontend against the backend.** Set `NEXT_PUBLIC_API_URL` in an
  `.env.example`, add CORS on FastAPI, and have `dev.sh` wire the two together.

## P1 — writes that stay in this browser or disappear

Every write lives in component state or `localStorage`:

- [ ] **Submissions disappear on reload.** They're `useState` in
  `lib/solution.ts:158`. The profile's "26 submissions" is seed data, so a new
  submission never shows up there.
- [ ] **Votes reset on reload.** They're `useState` in `components/ui/Votes.tsx:11`
  and never sent anywhere.
- [ ] **Blog entries, comments, org joins/creates and profile edits**
  (`lib/posts.ts`, `lib/comments.ts`, `lib/orgs.ts`, `lib/profile.ts`) are
  localStorage overlays. Nobody else can see them.
- [ ] **Org join requests** ("ask to join") can't be approved, because no admin
  view exists.

## P1 — product gaps found while browsing

- [ ] **Labs → Problemset publishing** (`labs-publish`). A project has Build and
  Preview (`toProblem` is only used to render the preview,
  `components/labs/ProjectView.tsx:91`). It has no publish or submit-for-review
  step, so a finished project can't become a problem. Projects also live only in
  `localStorage` (`aoj:labs:v1`).
- [ ] **Problem page lacks editorial, submissions and discussion links**
  (`problem-hub`). The blog has editorials ("Round #7 — Editorial") but
  `/problemset/[code]` doesn't link to them. The page also shows no "my
  submissions" history and no discussion.
- [ ] **Solved/attempted status in the problemset** (`solve-status`). Rows show
  global solved counts and acceptance, but nothing marks your own state.
  The list also has no title search.
- [ ] **Contests and rating** (`contests`). The sample content is all rounds
  ("Round #8 … rated below 2100", score distribution 500–3000). There are no
  contest pages, no countdown or registration, no standings, no rating or
  rating history on profiles, and no virtual participation.
- [ ] **Edu personal progress** (`edu-progress`). The "Studied" filter is a
  popularity band (`noneLabel="by anyone"`). You can't mark an entry as done or
  see how far through the curriculum you are.
- [ ] **Edu notes: 548 of 576 entries say "Nobody has written this one up
  yet."** There's no "write these notes" call to action linking to the editor
  (`components/EduArticleView.tsx:72`). Writing them is also a content task.
- [ ] **Interactive problems**. The Round #8 post asks readers to "read the
  help page on interactive problems", but `data/help.json` has no such topic.
  The judge and Labs don't support an interactor either.
- [ ] **Notifications for @mentions and replies** (`notifications`). Mentions
  render as links, but nobody is told about them.
- [ ] **Status page**. The outage postmortem's comments promise one ("Yes, a
  simple one. Soon.").

## P2 — polish and housekeeping

- [ ] **Footer GitHub link is a placeholder.** `data/site.json:5` has
  `"repo": "https://github.com"`.
- [ ] **Accessibility names**
  - The filter-bar select buttons in Problemset (Difficulty/Org/Author/Sort),
    Blog and Orgs have no accessible name. Screen readers announce just
    "button".
  - The Workbench language picker has no accessible name either.
  - New project dialog: the name field's accessible name is its placeholder
    ("Largest rectangle") rather than "Project name". The create button is
    announced as "⏎".
  - Problemset row links have no accessible name of their own.
- [ ] **README is stale on Labs tabs.** It lists *Input format* and *Samples*
  tabs, but the app shows Overview, Statement, Constraints, Solution, Tests,
  Checker, Input validation and Files. It also mentions `frontend/lib/content.ts`
  and `lib/labs.ts`, which are now `lib/content/` and `lib/labs/`.
- [ ] **`backend/README.md`** still says "Not built yet". Update it as the P0
  work lands.
- [ ] **Redirect-only routes.** `/setter` and `/problemset/new` both redirect to
  `/labs`. Keep them as aliases on purpose, or remove them.
- [ ] **No tests.** Neither half has any. The Labs tools (verifier, validator,
  generator, checker in `lib/labs/`) and the Markdown/LaTeX parsers
  (`lib/markdown.ts`, `lib/latex.ts`, `lib/math.ts`) are pure functions that
  would be easy to cover.
- [ ] **No CI.** Running `tsc`, `lint`, `data:check` and `build` on every push
  would keep the current clean state from slipping.
