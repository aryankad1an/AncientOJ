# HLD: Labs

> **This is the plan Labs was built from, kept as it was written.** Where it and
> the code differ, the code is right. Since it was written:
>
> - The Overview is a title, a source (AncientOJ unless the problem was set
>   elsewhere first), limits and the co-authors. Tags, difficulty and the
>   organisation are gone: a published problem starts unrated and untagged.
> - Co-authors are one field (`MemberPicker`) that finds members by handle.
> - Every text of the statement is Markdown with maths between `$` signs, in
>   the blog's editor. The LaTeX mode, its parser and `\includegraphics`
>   pictures are gone.
> - Two checkers ship: `wcmp` (tokens) and `rcmp` (reals, within the tolerance
>   the project sets). `ncmp`, `fcmp`, `rcmpN` and `yesno` are gone; the judge
>   still knows `yesno`, for problems published with it.
> - A custom checker reads streams. The submission's output is its standard
>   input, and the test's input and expected output are passed to `check`. It
>   starts out accepting nothing, and is an error until it is written.
>   One saved with `reads` empty still gets the three files as lines. What it
>   accepts is said in the statement, by the setter: the checker has no note.
> - Publishing has no dialog. The Checks page (`tab=checks`) lists what each
>   section still needs, with a link to it, and publishes once nothing does.
> - A project is renamed by clicking its name in the bar.
> - A build keeps each test's last result on screen until the new one is in,
>   and marks only the tests it was asked for.
> - The statement's editors take pictures: chosen, pasted or dropped. A large one
>   is compressed in the browser first, and each can be given a width and a
>   height: `![](tree.webp =300x200)`, or one side of it, `=300x`.
> - The Validator section holds one optional function that reads a test on its
>   standard input and says if it is valid. A test it turns down is not answered
>   or judged, and is an error. Nobody has to write one: without it there is a
>   warning. What its editor starts with is not run until it is changed.
> - What the checks find is an error, which has to be put right before
>   publishing, or a warning, about something optional.
> - The declared input format is off for now. Its tab and its check in the
>   build are gone; the code is kept, marked as unused, to come back.
> - A section's own button sits on that section's bar, not the project's.

A new Rust service, `labs`, owns projects. The API stays the only thing the
site talks to. The judge gains what Labs needs to run a setter's programs and
to judge a published problem with its own checker.

```
web ──/api──▶ api (FastAPI) ──/labs/* forwarded, member attached──▶ labs (Rust)
               │   │                                                │   │
               │   └── publish: asks labs for the package,          │   └── Postgres, schema `labs`
               │       writes the problem                           │       (reads public.users, public.problems)
               │                                                    │
               └──── runs, submissions ──▶ judge (Rust) ◀── executions, submissions
```

## Parts

### `labs` (new, Rust)
- **HTTP.** axum, on a port reachable only by the API (8081 in compose,
  published on loopback at 8091 for development, like the judge).
- **Who is asking.** Every request carries a shared key (`LABS_KEY`) and the
  member's id, both set by the API. A request without the key is refused. Labs
  never sees a cookie.
- **Storage.** Postgres, in a schema of its own (`labs`), migrated by labs
  itself on start. A project is one JSON document (the shape the screens
  already use) plus columns for what is queried: owner, name, timestamps,
  revision, the published code. Coauthors are a table, so "projects I can
  open" is one query. Pictures are a table of bytes. What a build produced
  (generated inputs, answers, verdicts) is a table keyed by project and test,
  never inside the document, so a save never carries megabytes.
- **Reads, never writes, two of the API's tables**: `users` (handle to id for
  coauthors, and handles to show) and `problems` (whether a published problem
  is approved, for the shelf).
- **The rules.** The format verifier and the input validator are ported from
  `frontend/lib/labs` to Rust. The browser keeps its copy for feedback as the setter types. The server's copy decides whether a
  test is valid and whether a project can be published.
- **Programs.** A setter writes a function. Labs wraps it in a harness for
  its language (C++20, Python 3, Java 17, Rust) and sends the whole program to
  the judge:
  - a generator is handed a seeded random source. The seed is the
    setter's, or else comes from the test's id.
  - a validator reads the test's file on its standard input, and exits 0 when
    it is valid.
  - a checker reads the submission's output on its standard input, and the
    test's input and answer from files beside it. It exits 0 to accept.
- **Builds.** A build is a background task per project:
  1. generate every scripted test;
  2. validate every test, where the setter has written a validator;
  3. run the reference solution on every input, which gives the answers the
     solution is responsible for;
  4. judge the solution on every test with the project's checker.

  Each step says how far it has got, which the screen polls, and the build
  table is written once it ends. One build runs per project at a time. A test's build is stamped with a
  fingerprint of what it was built from, so an edit marks it stale.
- **Package.** For publishing, labs answers with everything the problem
  needs: meta, limits, the checker (with the wrapped program if custom), every
  test's input and answer, the samples, pictures and coauthors. It refuses
  unless the project is ready (PRD P1), and says what is missing.

### `api` (FastAPI)
- **Gateway.** `/labs/{path}` is forwarded to labs with the key and the
  member. Visitors get 401 before anything is forwarded. Labs' status and
  `detail` are passed back unchanged. A picture on its way to Files is looked
  over first (`services/pictures.py`, in docs/blog-profiles/LLD.md).
- **Publishing.** `POST /labs/projects/{id}/publish` is the API's own route.
  It takes the statement as the page renders it (the browser owns the
  Markdown and LaTeX parsers), asks labs for the package, and writes the
  problem, tests, coauthors, pictures and Labs publication marker in one
  transaction. The browser, package and saved project must agree on the
  revision. `DELETE …/publish` unpublishes.
- **Problems gain:** where they came from (`seed` or `labs`, and the
  project), whether they are approved, the checker program (never sent to a
  reader), and their pictures. Loading the seed only touches seed problems.
- **Versions.** The `problems` row is always what the problemset has. A new version
  of an approved problem waits in tables of its own, so nothing public can read it
  by mistake, and is moved into the row when it is approved.
- **Approval.** `PUT /problems/{code}/approval`, operators only, for the edition they looked at.
- **Listing** has the approved problems, and what waits for those who may see it.
  The filter lives on the page.
- **Judging** sends the judge the full checker: `exact`, `tokens`, `ints`,
  `yesno`, `float` with its tolerance, or `custom` with the program. A problem
  whose checker the judge has is no longer refused.

### `judge` (Rust, extended)
- **Checkers.** `ints`, `yesno` and `float` join `exact` and `tokens` as
  in-process comparisons. `custom` carries a language and a source. It is
  compiled once per solution, in a directory of its own, and run after each
  test in the same sandbox. Exit 0 accepts, exit 1 rejects, anything else is
  the checker failing, reported on that test.
- **Executions.** `POST /executions` runs one program on several inputs and
  keeps each run's whole stdout (up to 128 MB in all), its exit and its
  limits. It shares the queue and the workers with submissions. A finished
  execution is dropped once it has been read.

### `web`
- `/labs` renders the existing screens. The browser store becomes an
  API-backed store with the same function names, so the tabs barely change:
  edits are kept in the browser and sent on save, and a failed save says so on
  the project bar.
- Build state, the publish control and the operator's approval are new
  pieces made from existing primitives (UX).
- `/problemset` gets one more filter, approved or waiting, in the link.

## Contracts (summary; LLD has them field by field)
- labs: projects (list, create, read, patch, duplicate, remove), files (add,
  read, remove), build (start, read), package, publication status, users
  (who can be credited).
- api: the gateway, publish and unpublish, approval, `approved` on problems,
  problem pictures.
- judge: `checker.kind` widened, `/executions`.

## Decisions
- **A service of its own, behind the API.** Labs needs no session or account
  logic of its own, and the browser keeps talking to one origin. The cost is
  one forwarding hop on calls that are small or rare.
- **One JSON document per project.** The screens already treat a project as
  one value, and none of its inside is queried. Columns hold only what lists
  and access need.
- **Builds kept apart from the document**, so saves stay small and a
  stale build is visible rather than silently mixed with new edits.
- **The browser renders the statement for publishing.** The parsers are
  written once, in TypeScript, and the preview is already the published page.
  The API validates the shape and size of what it is sent, and owns where the
  pictures point.
- **Harnesses in labs, not the judge.** The judge stays a runner of whole
  programs. Only labs knows what a generator or validator function is.
- **Two kinds of saving.** Typing writes to the browser alone. The service is
  written to when somebody presses save, runs the tests or publishes, so it gets
  a few whole saves in place of one for every pause, and co-authors never see
  half an edit.
- **Concurrent edits.** Each save checks its base revision under the project
  lock. On conflict the page reads the newer project and puts both editors'
  changes together. Where both changed the same part, nothing is sent until the
  editor picks a side, and both sides are kept until then.
- **Approval decides what is public.** A problem, or a new version of one, is its
  setters' and the operators' until it is approved. The version approved before
  stays public meanwhile, so an edit never takes a problem off the problemset.

## Non-functional
- A save answers in under 50 ms.
- A build of 60 small tests finishes in well under a minute with two judge
  workers. Compiling dominates, so each distinct program is compiled once per
  build.
- A project's tests, inputs and answers together are capped at 128 MB, the
  most the judge accepts in one submission. A build that crosses it stops and
  says so.
- If labs is down, the rest of the site works. `/labs` says the service is
  not running.
