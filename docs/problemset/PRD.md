# PRD: Problemset on the real judge

## Why
The judge works, but only from a script. A solver has to be able to open a
problem on the site, write a solution, and see the judge's verdict test by
test. That is also how the judge gets tried out.

## Who
- **Visitor.** Browses the problem list and reads statements.
- **Member.** Signed in. Runs and submits solutions.

## Requirements

### The list
- L1. `/problemset` lists every problem with its code, difficulty, title,
  author, organisation, solved count, acceptance and the date it was added.
  It filters by difficulty, organisation, author and tags, and sorts by any
  column. A view is a link.
- L2. A search finds a problem by words of its title or by its code.
- L3. A member's list marks what they solved and what they tried. A visitor's
  marks nothing.

### A problem
- P1. `/problemset/p001` shows the statement: the input, output,
  samples, notes and source. It also shows the time and memory limits. How
  answers are checked is not shown: a solver has no use for it. An unknown code is a not-found page.
- P1a. It lists up to ten entries that link to the problem, the most liked
  first. Its tags are hidden until asked for, since they can give the idea away.
- P1b. An operator sets its level and up to eight tags there. A setter cannot,
  and publishing again changes neither. One still loaded from the seed takes
  both from the seed.
- P2. Beside the statement, an editor in C++20 or Python 3. Only languages
  the judge runs are offered. The draft is kept in this browser, as before.

### Judging
- J1. **Run** judges the solution against the samples, or against input the
  solver typed. For typed input, it shows what the program printed, with
  verdict EX, since there is nothing to compare it with.
- J2. **Submit** judges the solution against every test the problem has, the
  samples included. It shows the verdict, the test it first failed on, the
  time and memory used, and a line per test.
- J3. Both need you to be signed in. A visitor who tries is told to sign in.
- J4. A problem whose checker the judge does not have yet (real numbers, or a
  custom checker) can be read, but not run or submitted. The reason is given.
- J5. When the judge is not running, the solver is told that, rather than
  getting a verdict.

### Tests
- T1. An operator loads the sample problems (a problem taken out of them goes from the site too), and adds tests to one from a
  folder of `name.in` and `name.ans` files. A problem's tests are numbered
  in the order they were added.
- T2. Whoever sets a problem, and whoever is credited beside them, always has an
  account here, so their name links to a profile. A setter who has none yet gets
  one when the problems are loaded, which nobody can sign in to. A setter's
  account cannot be deleted while they have problems. When a setter renames
  themselves, their problems show the new name.

## Not now
Keeping submissions across a reload, "my submissions", solved marks, stopping
a submission at its first failure, problems written in Labs, and rate limits.

## Done when
L1–T1 each have tests. In a browser, a signed-in member opens a problem, runs
the samples, and submits. They get AC for a correct solution, and WA, TLE, MLE,
RE or CE for the matching wrong ones, test by test.
