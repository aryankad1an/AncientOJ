# Stories: Problemset on the real judge

- [ ] **PS-1 Problems stored.** Migration 0006, `load_seed`, `add_tests`, CLI, `run.sh`. *Done when* T1 has tests.
- [ ] **PS-2 Problems served.** `GET /problems`, `GET /problems/{code}`. *Done when* L1's data and P1 have tests.
- [ ] **PS-3 Judging through the API.** `/run`, `/submissions`, judge client, refusals. *Done when* J1–J5 have tests, with the judge faked.
- [ ] **PS-4 Pages.** List and problem routes, `ProblemTable` props, `lib/judge.ts` on the API, judged languages. *Done when* the page tests cover something, nothing, and no answer.
- [ ] **PS-5 Verification.** In a browser, against the running judge: AC, and each wrong verdict.
