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
  each sample becomes a test. `backend/run.sh` runs it on every start, so a
  developer always has the problems. A container deployment runs it by hand.
- **The API is the only way in to the judge.** It checks the member, the
  language and the checker, then:
  1. builds the judge's request from the problem: its limits, its checker,
     and either the cases sent with a run or every stored test for a
     submission;
  2. queues it;
  3. polls the judge until it is done.

  It answers in the site's existing `RunResult` and `Submission` shapes, so
  the browser's call stays one request and one answer.
- **Judge address.** `JUDGE_URL` is `http://127.0.0.1:8090` for local
  development and `http://judge:8080` in compose. When nothing answers there,
  the API returns 503.
- **Pages.** The list and the problem page are server-rendered from the API,
  like the blog. The editor and the results are the existing client
  components; only their source of data changes.

## Decisions
- **Wait inside the API rather than poll from the browser.** It is one
  request, the shapes already exist, and runs take seconds. Polling from the
  browser can come with a live per-test view later, without changing the
  judge.
- **Submissions are not stored yet.** The judge's own memory is enough to
  try it out. Storing them comes with "my submissions".
- **The checker is mapped, not emulated.** `exact` and `tokens` go to the
  judge as they are. `float` and `special` are refused until the judge's
  slice 2 brings those checkers.
