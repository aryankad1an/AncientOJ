# PRD — Submission workspace

> **This is the plan the workspace was built from, kept as it was written.** Where
> it and the code differ, the code is right. Since it was written:
>
> - **Results** holds submissions only. The current one fills the sheet, and a
>   scroll settles on the past ones below it.
> - Runs show in a panel under the code: **run samples** opens it on the samples,
>   **custom input** on an input of the solver's own beside its output. Only the
>   latest run of each is kept.
> - The notice that code and verdicts are public is gone from the page.
> - A submission is saved as it arrives, before it is judged. One whose judging is
>   held up shows as **Judging**, and gets its verdict by itself later.

## Goal

A solver can focus on Three Piles, try code privately, submit it for a
verdict and find the exact solution later. Anyone visiting a profile can
read that person's submissions and blog entries.

This release revises the problem list and judging history in [Problemset](../problemset/PRD.md),
the profile scope in [Blog and profiles](../blog-profiles/PRD.md) and the
results experience in [Editor languages](../editor-languages/PRD.md).

## Requirements

### The problemset

- **P1.** Three Piles keeps its existing identity, AOJ-P002, and is the only
  available problem. Remove the other questions from the problemset, its
  counts and its navigation. Old links to them lead to a missing problem.
  They can no longer be run or submitted.
- **P2.** Treat every problem as unrated for now. Omit difficulty labels,
  filters and sorting. Hide problem tags and tag filters by default, keeping
  the tags for future use. Previous filter choices must not hide Three Piles.
- **P3.** The first section of Three Piles contains only its title and the
  linked author, currently aryan, underneath. Keep the statement, input,
  output, constraints, samples, notes and source. Keep time and memory
  limits available outside the first section and enforce them as before.

### Writing and checking code

- **E1.** Keep the editor for code. Move Run and Submit to the top alongside
  Upload and Templates. Keep all four supported languages, drafts, keyboard
  shortcuts and file actions working. Focusing or typing in the editor must
  leave its edges free of the red-orange highlight. Keyboard focus must
  remain visible in both themes.
- **E2.** Give results a separate, expandable tab at the bottom of the
  problem page. Solvers can open it without starting a new attempt, including
  while the editor is closed. Keep runs and submissions distinct within it.
  Sample selection, custom input, progress, errors and results belong here.
- **E3.** Starting an attempt opens the corresponding part of the results
  tab. A solver can collapse it while waiting and return to the result
  without repeating the action. Opening or closing either area preserves
  the draft, custom input and reading position on desktop and mobile.

### Practice and submission

Only signed-in members can run or submit. Before submitting, members can
tell that their code and verdict will be public, including for failed attempts.
This applies to every way of submitting, including file submissions.

| Action | What is checked | What the solver learns | Public history |
| --- | --- | --- | --- |
| Run samples | Published examples only | How many samples passed, with expected and actual output for comparisons | None |
| Run custom input | Input supplied by the solver | What the program printed or why it failed, without a correctness claim | None |
| Submit | The tests in order up to the first that fails, regardless of the selected run input | Official verdict, first failing test when applicable, and available time, memory and test results | One entry per completed submission |

- **J1.** Reserve Accepted and AC for successful full submissions. A passing
  sample run reports samples passed everywhere, including individual results.
  A failed run identifies the sample mismatch, compilation error or execution
  failure in the context of that run. This distinction holds even when the
  available tests happen to be identical to the samples.
- **J2.** Solvers can revisit each run during the current problem visit.
  Practice runs stay private and never change the recorded submission verdict.
  Signing out or switching accounts clears access to the previous member's runs.
- **J3.** A refused attempt or unavailable judge gives a reason and leaves
  prior history intact. A submission that could not be saved must not be
  presented as saved. Loading failures must be distinguishable from an
  empty history.

### Finding submissions again

- **S1.** Keep every completed submission with the submitting account,
  including wrong answers, compilation errors and other unsuccessful
  verdicts. Separate intentional submissions of identical code count
  separately. Reloading or reopening results never creates another attempt.
  History survives a new browser, sign-out, account rename and site restart.
- **S2.** Every profile has exactly two activity tabs, Submissions first
  and selected by default, then Blog entries. Anyone, including a signed-out
  visitor, can browse all of that profile's submissions, newest first.
  An account without submissions has an empty history. Blog entries retain
  their existing readership and author actions.
- **S3.** Each attempt identifies the problem, submission time, language
  and verdict. Anyone can open it to read the exact code submitted and
  review the result, even after the author edits their draft or changes
  languages. Reading a submission leaves the reader's draft untouched.
  Hidden test inputs, answers, program output and diagnostics stay private.
- **S4.** With the editor closed, the signed-in solver sees their latest
  completed submission verdict for this problem. Selecting any verdict,
  including WA and AC, opens the bottom tab directly to all of that solver's
  submissions for this problem, newest first. The same history is available
  after a reload. Without a submission, there is no verdict to display.

## Acceptance checks

1. A visitor finds only Three Piles, opens it by its existing link and sees
   the title and author alone in the first section. A retired problem cannot
   be opened or judged.
2. A member runs the published sample successfully and sees one sample
   passed. They run custom input and can still review the sample run.
   Their profile has no submissions and closing the editor shows no verdict.
3. The member submits a wrong solution, then fixes the draft and passes the
   sample. Closing the editor still shows WA. Selecting WA opens the saved
   wrong attempt with its original code. Submitting the corrected solution
   adds AC above WA. Both remain available after a restart.
4. A signed-out visitor reads both attempts from the renamed member's
   profile and switches to Blog entries. The visitor cannot see drafts,
   practice runs or hidden test contents. A second member opening Three Piles
   sees only their own attempts in the problem's submission history.
5. On a phone and with a desktop keyboard, a solver can edit, run, collapse
   results, return to them and submit without losing work or seeing the
   red-orange editor border. A judge outage leaves the last verdict intact.

## Outside this release

Restoring attempts lost before history was introduced, keeping practice
runs across visits, adding more profile tabs, and introducing problem ratings.
