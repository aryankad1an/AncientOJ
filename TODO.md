# TODO

What the site does not do yet, as of 2026-12-17. Each item is the size of an
issue: take one, say so on its issue (or open it), and send a PR. Built so far:
accounts, the blog, profiles, the inbox, the problemset with the judge, and
Labs from first draft to published problem.

## Shipping

- [ ] **CI on every pull request.** Run the suites from the README (frontend
  `npm test`, `tsc`, `lint`, `data:check`; `backend/test.sh`; `judge/test.sh`;
  `labs/test.sh`) and block the merge when one fails.
- [ ] **Deploy on merge.** A merge to `main` builds and restarts the live
  site's containers, so a merged change is live within minutes, with no one
  deploying it by hand.
- [ ] **A status page.** Says whether the site, the judge and Labs are up.

## The problemset

- [ ] **Your own state on the list.** Mark the problems you solved and the ones
  you tried, and let the list be searched by title.
- [ ] **Rating and tagging published problems.** A problem from Labs starts
  unrated and untagged. Operators need a way to set both from the problem page.
- [ ] **Editorial and discussion links.** A problem page does not link to the
  blog entries that discuss it.
- [ ] **Interactive problems.** Neither the judge nor Labs runs an interactor.

## Labs

- [ ] **Input validation, back on.** It is switched off; its code is kept
  (marked as unused in `labs/src` and dormant in `FormatTab`). It returns with
  its tab in `frontend/data/labs.json` and its step in `labs/src/build.rs`. It
  reads the ranges older projects declared, and no page declares them any more,
  so it also needs a way to do that.

## Sections still to build

- [ ] **Edu.** The curriculum screens exist (`TBD in other phases`); they need
  the API behind them, your own progress through them, and notes for the
  entries that say "Nobody has written this one up yet."
- [ ] **Organisations.** The screens exist; they need the API, joining, and an
  admin view to approve those who ask to join.
- [ ] **Contests and rating.** Contest pages, registration, standings, a rating
  and its history on profiles, and virtual participation.
