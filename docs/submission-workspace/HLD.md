# Submission workspace — high-level design

> **This is the plan the workspace was built from, kept as it was written.** Where
> it and the code differ, the code is right. Since it was written:
>
> - **Results** holds submissions only. The current one fills the sheet, and a
>   scroll settles on the past ones below it.
> - Runs show in a panel under the code: **run samples** opens it on the samples,
>   **custom input** on an input of the solver's own beside its output. Only the
>   latest run of each is kept.
> - The notice that code and verdicts are public is gone from the page.
> - A submission is saved as it arrives, before it is judged, with the verdict
>   `RUN` and an empty report, and the request returns it at once. It then waits
>   for its member's turn in the [queue](../site.md#judging).
>   `judging.keep_up`, a thread of the API, looks every 3 seconds for a saved one
>   that is not lined up, which is what a restart of the API or the judge leaves
>   behind. One the judge took without giving a verdict is tried again after 5
>   seconds, then twice as long each time, up to 10 minutes. While a submission in
>   its lists is `RUN`, the page reads them again every second for the first 30
>   seconds, then every 3.

The [PRD](PRD.md) makes full submissions public and durable. A practice run
belongs to one member's visit to a problem. Only a committed submission can
change the verdict shown beside the closed editor.

## System boundaries

Keep the [problemset](../problemset/HLD.md) deployment. Next.js serves pages
and forwards same-origin requests to FastAPI. FastAPI authenticates members,
selects tests, waits for the Rust judge and owns publication. PostgreSQL is
the source of truth for submission history. The judge's bounded, in-memory
job store remains an execution detail. Reading history never calls the judge.

| Operation | Access | Contract |
| --- | --- | --- |
| Run samples or custom input | Member | Return a private practice result for the selected input mode. No history write. |
| Submit | Member | Judge the submitted source against the full problem, then return the saved attempt. |
| Browse profile submissions | Public | Resolve the current handle to an account and page through that account's summaries. |
| Browse my submissions for a problem | Member | Scope the same history query to the authenticated account and requested problem. Its first result supplies the latest verdict. |
| Read a submission | Public | Return the exact submitted source and the public result for one permanent attempt ID. |

Keep the existing run and submit operations separate. Add history reads to
the same API. Use the existing session cookie, origin checks and request
limits. Derive the submitter from the authenticated request. A profile
handle, draft owner or browser-supplied account cannot assign authorship.

## Published problems · P1–P3

Make Three Piles the sole entry in the published problem and statement
seeds. The existing loader updates AOJ-P002 in place, preserves its author
relationship, regenerates samples and retains generated and operator-added
tests. Removing the four other entries also removes their problems and tests
on import. The list, counts, detail lookup and both judging paths use the
same imported catalog. Retired codes fail lookup before any job is queued.

Use unrated as the published difficulty. Keep tags in the catalog for future
use. Exclude difficulty and tags from the active problemset controls and
ignore obsolete URL settings, including filters whose choices disappeared
with the retired problems. Keep the linked author and title in the opening
section. The statement still carries the limits and other problem content,
and the judge still enforces those limits.

## From an attempt to a result · J1–J3, S1, S3

1. **Capture the attempt.** All submission entry points, including keyboard
   and file actions, disclose public visibility before dispatch. Capture the
   source and language once. The API validates the request, resolves the
   member and problem, and prepares the inputs. Release the database
   connection before waiting for the judge. Keep the existing synchronous
   browser request and API polling model across all four languages.
2. **Practice.** Let the browser select the mode. FastAPI takes samples and
   expected answers from the published statement. For custom mode it uses
   the supplied input without an expected answer. Keep the
   mode with the result even if compilation fails before any case runs.
   Map sample comparisons to pass counts and individual pass or mismatch
   outcomes. Custom runs report output or execution failure. Reserve AC
   and Accepted for full submissions throughout the browser. Return practice
   results only to the requesting member and exclude them from shared caches.
3. **Full judging.** The API selects every stored test independently of
   practice settings. Capture which tests are public samples when building
   the job. Match results against that snapshot. Reject inconsistent results.
   The judge currently reports some worker failures as runtime errors.
   Give infrastructure failures a distinct outcome on the internal judge
   contract so the API can report unavailability without publishing a
   false runtime verdict or relying on diagnostic text. A genuine
   compilation error is a completed submission even with no executed tests.
4. **Protect hidden tests.** The current API includes hidden case text in
   submission responses. Replace that behavior before enabling publication.
   Build one public result in FastAPI for both immediate and later reads.
   For hidden cases allow only test position, verdict and resource usage.
   Omit inputs, answers, output and diagnostics, including excerpts and
   messages echoed into summaries. Preserve the first failing position,
   public sample comparisons and applicable compiler feedback. Never store
   the raw judge response in history or infer visibility from today's sample
   count when reading an old attempt.
5. **Publish atomically.** Commit the exact source sent to the judge and its
   public result together in a short transaction. Return success only after
   commit. Refusals, service outages and failed writes produce an error and
   leave prior history intact. If confirmation is lost, refresh history
   before offering another submission. Reads, pane changes and reconnects
   never replay a write.

## History and identity · S1–S4

Use SQLAlchemy and an additive Alembic migration. Give each attempt a
permanent database identity independent of the judge job ID. Associate it
with the stable account and problem identities, preserving history through
handle changes and repeated seed imports. Prevent cascading deletion of
published attempts. Store searchable summary information relationally and
the public test report as an immutable JSONB snapshot independent of the
replaceable test records. Keep source text verbatim. No history is imported
from illustrative profile data or the judge's temporary store.

Give each deliberate Submit action a fresh request identifier scoped to
the member. Enforce uniqueness at commit so a repeated delivery returns
the original saved attempt and a conflicting reuse is rejected. Two
deliberate submissions of identical text remain separate. This guarantees
one published record per action even if concurrent deliveries reach the
judge twice.

Index both account history and account history within a problem. Use
bounded cursor pages ordered by API receipt time then permanent identity,
newest first, with the same ordering for the latest verdict. Fetch source
and test reports only on detail reads. Render submitted text as inert,
read-only content, isolated from editable drafts. Keep request bodies,
custom input and judge output out of application logs.

## Browser state and freshness · E1–E3, J2–J3, S2–S4

- **Problem visit.** The problem page owns the active attempt, private run
  history, custom input and saved history independently of editor and
  results visibility. Keep per-problem, per-language drafts and existing
  upload, template and shortcut behavior. Place Run and Submit with the
  editor tools. Keep practice controls, progress, errors and history in the
  expandable bottom area. Open the relevant results on dispatch. Completion
  updates state without undoing a later collapse or changing reading position.
  Preserve keyboard focus visibility without the red-orange editor border.
- **Private state.** Keep every run for this visit in memory. Clear it and
  custom input on departure, sign-out or account change. Revalidate identity
  when a tab resumes, discard late responses from a previous session and
  keep personalized reads out of shared caches. Drafts and practice results
  never enter public history.
- **Problem history.** Load the first page for the signed-in member even
  when the editor is closed. Selecting the latest verdict opens that problem's
  submission history directly. Merge a confirmed submission by permanent
  identity and refresh the newest page. An older response, practice run or
  failed attempt to contact the judge cannot replace a confirmed verdict.
- **Profiles.** Both own and public profiles start with Submissions and
  retain Blog entries as the only other activity tab. Use the same summary
  and detail reads for visitors and members. Load blog and submission data
  independently so either can remain available if the other fails. Distinguish
  loading, empty history and retryable read failures on both surfaces.

## Release and verification

Back up the catalog and operator-added tests before the first reduced seed
import, since the loader deletes absent problems. Both local startup and
Compose migrate before importing. Deploy the judge's additional failure
signal first. Coordinate the API and browser cutover
so older clients cannot publish code without the visibility notice. Require
the new submission request identifier for publication and prompt stale
clients to reload. On rollback, suspend publication, retain saved attempts
and restore retired content from backup if needed. Keep hidden-case
filtering in place.

Verify the [five acceptance checks](PRD.md#acceptance-checks) with fresh and
upgraded databases. Include repeated imports, duplicate delivery versus
intentional resubmission, pagination during new writes, a failed commit and
an unavailable judge. Check the immediate response, stored report and
signed-out detail read with distinctive hidden input, answer, output and
diagnostic text. Exercise account changes during an in-flight run and
verify the WA → passing sample → AC sequence across reload and restart.
