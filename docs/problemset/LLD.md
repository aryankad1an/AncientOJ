# LLD: Problemset on the real judge

## Tables (migration 0006)
- `problems`:
  - `id`, `code` (unique), `title`, `difficulty`, `tags text[]`, `author`
    (the seed handle), `org?`, `added date`, `solved`, `acceptance`;
  - `time_ms`, `memory_mb`, `checker jsonb`;
  - `doc jsonb`: origin, statement, input, output, constraints and notes.
- `problem_tests`: `id`, `problem_id` (foreign key, cascading),
  `position`, `sample bool`, `name`, `input`, `answer`, `note`. It is unique on
  `(problem_id, position)`.

## Endpoints
| Method and path | Does |
| --- | --- |
| `GET /problems` | `Problem[]`, ordered by code |
| `GET /problems/{code}` | `FullProblem`, where `code` is `p001` or `AOJ-P001`; 404 when there is none |
| `POST /run` `RunIn{problem, language, source, cases[{id,input,expected}]}` | `RunResult`. Member only. A case with id `custom` comes back as EX, with its output |
| `POST /submissions` `SubmitIn{problem, language, source}` | `Submission`, judged on every stored test. Member only |

Refusals:
- 401 when not signed in;
- 404 for an unknown problem;
- 422 for a language other than `cpp20`/`python3`, or a checker other than
  `exact`/`tokens`;
- 422 when the problem has no tests;
- the judge's own 422, passed on as it was said;
- 503 when the judge is unreachable, or still not done after 10 minutes.

## Services
- `problems.load_seed(db) -> int` upserts by code, replaces the samples, and
  keeps any tests that are not samples.
- `problems.add_tests(db, code, folder) -> int` appends `*.in` files paired
  with `*.ans`, in name order, as tests that are not samples.
- `problems.listing(db)`, `problems.full(db, code)`.
- `judging.run(db, member, RunIn) -> RunResult`, `judging.submit(db, member,
  SubmitIn) -> Submission`. Both call `judge_client.judge(body) -> dict`, which
  POSTs to the judge, then GETs every 150 ms until `status` is done. It uses
  httpx; a connect error or a timeout raises `JudgeDown` (503).
- How a judge result maps to the site's shapes:
  - `RunResult` is `{id, verdict, cases, message}`, with `id` = the judge id.
  - `Submission` is `{id, problem, language, verdict, failedOn, ms,
    memoryKb, at, cases}`.
  - Each case carries `input`, `expected` and `output` for runs only.
  - In a run, a `custom` case's AC or WA becomes EX, with the message "custom
    input: nothing to compare against". Its other verdicts stand.
- `cli problems` calls `load_seed`, and `cli tests CODE DIR` calls
  `add_tests`. `run.sh` runs `cli problems -q` after migrating.

## Frontend
- `app/problemset/page.tsx` reads `/problems`, then renders `ProblemTable
  problems=…`. When nothing answers, it renders `Unreachable`.
- `app/problemset/[code]/page.tsx` reads `/problems/{code}`. `null` gives
  `notFound()`, `undefined` gives `Unreachable`, and anything else is
  `ProblemView`. `generateMetadata` gives the title.
- The `[[...rest]]` route under problemset goes.
- `ProblemTable` takes `problems: Problem[]` and works out its orgs, authors,
  tags and counts from them, through a pure `problemFacets(problems)` in
  `lib/content/problems.ts`.
- `lib/judge.ts`:
  - posts to `/api/run` and `/api/submissions` through `lib/api.ts`'s
    `call`, so the API's `detail` reaches the sheet;
  - the local fake judge goes, and `JUDGE_READY` goes with it;
  - `JUDGED = ["cpp20", "python3"]`.
- `Workbench` offers `LANGUAGES` filtered by `JUDGED`, and keeps a remembered
  choice only when it is one of them.
- The "TBD in other phases" header comes off the files now in use.
