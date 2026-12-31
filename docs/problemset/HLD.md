# HLD: Problemset on the real judge

```
browser ──/api──▶ api (FastAPI) ──HTTP──▶ judge (Rust, docs/judge)
                   │
                   └─ Postgres: problems, problem_tests
```

## Parts
- **Problems are stored** in Postgres, with each problem's statement
  document, limits and checker. Tests (input and answer, plus whether each is
  a sample) are kept in a table of their own, so a problem can have many
  tests without the statement carrying them. A CLI loads
  `backend/seed/problems.json` and `statements.json`; it is idempotent, and
  each sample becomes a test. compose's `migrate` service runs it on every
  start, so the site always has the problems.
- **The API is the only way in to the judge.** It checks the member, the
  language and the checker, then:
  1. builds the judge's request from the problem: its limits, its checker,
     and either the cases sent with a run or every stored test for a
     submission;
  2. queues it, the members taking turns ([Judging](../site.md#judging));
  3. polls the judge until it is done.

  It answers at once in the site's existing `RunResult` and `Submission` shapes,
  with the verdict `RUN`. The browser asks again until there is another.
- **Judge address.** `JUDGE_URL` is `http://127.0.0.1:8090` for local
  development and `http://judge:8080` in compose. When nothing answers there,
  the API returns 503 for a run, and keeps a submission to judge later.
- **Pages.** The list and the problem page are server-rendered from the API,
  like the blog. The editor and the results are the existing client
  components; only their source of data changes.

## Decisions
- **Poll from the browser.** The API first held each request until its verdict.
  One member's slow runs could then take all of its threads, and nobody else got
  a page. Now a request only lines its work up.
- **Submissions are stored** in Postgres before they are judged, with their
  code, report and long outputs (docs/submission-workspace).
- **The checker is mapped, not emulated.** `exact` and `tokens` go to the
  judge as they are. `float` and `special` are refused until the judge's
  slice 2 brings those checkers.
