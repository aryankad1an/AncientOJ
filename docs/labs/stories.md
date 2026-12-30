# Stories: Labs

- [x] **LB-1 Judge: checkers.** `ints`, `yesno`, `float`, and `custom` compiled once and run after each test. *Done when* unit tests pin each comparison and the custom checker's exit codes, and `judge/test.sh` passes.
- [x] **LB-2 Judge: executions.** `POST/GET /executions`, generic store, whole stdout under a 64 MB cap. *Done when* an integration test runs a program on several inputs and gets every stdout back.
- [x] **LB-3 Labs: service and storage.** Crate, config, migration, caller, projects CRUD, coauthors, files. *Done when* API tests cover owner, coauthor and stranger on each route.
- [x] **LB-4 Labs: rules.** Ports of the verifiers, the validator (with parsed values), `is_starter`, `review`, `readiness`, picture refs. *Done when* unit tests mirror the frontend's cases.
- [x] **LB-5 Labs: programs and builds.** Harnesses for four kinds in four languages, fingerprints, the build task, `judgedBy`. *Done when* a build against a running judge generates, validates, answers and judges a project in each language.
- [x] **LB-6 API: gateway, publishing, approval.** Migration 0009, `/labs/*` forwarding, publish and unpublish, approval, `approved` on problems, problem pictures, `load_seed` leaving Labs problems alone, `judged_by` sent to the judge. *Done when* pytest covers each, with labs and the judge faked.
- [x] **LB-7 Web: Labs on the API.** Store, build, publish dialog, save state, the tabs reading builds, the page. *Done when* vitest covers the store's merging and the rules with builds.
- [x] **LB-8 Web: approval and the filter.** `show` filter, unreviewed marks, the operator's toggle. *Done when* vitest covers the filter.
- [x] **LB-9 Containers and docs.** compose, README, backend README. *Done when* `docker compose up` runs all of it.
- [x] **LB-10 Verification.** In a browser: create, write, build, publish, solve, approve.
- [x] **LB-11 Versions of a problem.** Migration 0017, publishing into a version that waits, `seen_by` on every read of a problem and its submissions, approval of either, `waiting` in Labs' standing, the two versions on the problem's page. *Done when* tests show that an edit never changes or removes the approved problem before it is approved, and that nobody else can see what waits.
- [x] **LB-12 Working together.** Edits kept in the browser and sent on save, a save on top of a co-author's, the choice where both changed the same part, `saved_by`, and a `standing` an open page asks for. *Done when* tests show that no save undoes another's unseen, and that edits survive a closed page, a failed save and a newer version of the project.
