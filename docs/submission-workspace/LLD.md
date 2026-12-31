# Submission workspace — low-level design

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

Implements the [HLD](HLD.md) with the [UX reuse map](UX.md#component-reuse-map).

## Catalog and judging

- Trim both problem seeds to AOJ-P002, retain tags and set difficulty to
  unrated. Keep the existing loader and test generator. Accept unrated in the
  published problem type separately from Labs' selectable levels.
- In the Rust worker propagate sandbox failures as Broken and distinguish
  broken jobs in the serialized solution. FastAPI treats them as 503. Keep
  student runtime errors and compiler failures as normal verdicts.
- POST /run stays member-only. Keep the cases contract for compatibility.
  A single custom case selects its input, with no trusted expected answer.
  Other requests select the stored samples. Reject empty, duplicate and mixed
  selections. No writes. Preserve existing EX mapping. Send no-store.
- POST /submissions takes problem, language, source and requestId (UUID).
  The session supplies user_id. Refuse missing publication IDs with reload
  guidance. Before polling, resolve problem terms, snapshot tests including
  visibility, capture the UTC receipt time, then release the transaction.
  Reject inconsistent case identities, incomplete jobs and invalid verdicts.
  Build public cases by position. Hidden cases carry id, verdict, ms and
  memoryKb only. Public samples additionally carry bounded comparisons.
  Keep top-level diagnostics only for CE. Return committed detail.

## PostgreSQL and history API

Alembic 0008 creates submissions with bigint primary key id, restricted
bigint references user_id and problem_id, request_id UUID, at timestamptz,
language varchar(16), source text, verdict varchar(16), report JSONB
(failedOn, ms, memoryKb, cases, message). Unique (user_id, request_id).
Index (user_id, at, id) and (user_id, problem_id, at, id) for reverse scans.

- submissions.save(db, values) inserts with conflict handling and commits.
  Check for prior delivery before judging and on conflict. Return the existing
  detail for matching problem, language and source, otherwise 409. Database
  failure rolls back and reports save failure separately from judge errors.
- GET /profiles/{handle}/submissions resolves the current handle. GET
  /problems/{code}/submissions scopes by signed-in user and problem.
  Both return items and next (nullable cursor). Select only id as string,
  problem code, title, at, language and verdict. Order by (at, id) descending.
  Resolve before to the corresponding scoped row for a strict tuple bound.
  Read 21 for a page of 20. Omit the extra row. Invalid cursor returns 422.
- GET /submissions/{id} is public. Detail adds source and the report to the
  summary. Missing resource returns 404. Authenticated GET
  /submissions/requests/{requestId} checks an uncertain write for the caller.
  No read calls the judge. No raw report, draft, token or request ID is public.

## Browser

- ProblemTable ignores removed filter/sort parameters and invalid remaining
  facet choices. ProblemHead uses the published title and author. Place
  limits with Constraints in ProblemStatement. Keep Labs editing independent.
- useHistory uses TanStack infinite queries keyed by scope, account and
  problem, with separate immutable detail queries by submission ID. Cancel
  stale reads before merging saved attempts, invalidate profile and problem
  lists on success. Keep pagination and read failures local to History.
- ProfileSections selects the Segmented activity links using the tab query
  parameter (blog or default submissions). Load writing only for blog,
  retaining existing profile actions and public/own routing. Render shared
  History in profile mode with rows folded.
- ProblemView keeps Workbench and ResultsSheet siblings via SplitPane.
  Scope the visit to member and problem. Recheck the session on resume,
  clear private state on account change and ignore stale responses. Keep
  the draft hook, selected input, runner and panel state above both views.
  useJudgeRunner snapshots mode, language and source on dispatch and guards
  concurrent actions. Keep all runs in memory, newest first. Maintain the
  last action independently of saved history. Issue a fresh requestId per
  Submit. On lost confirmation check by request ID and refresh history.
- Dispatch opens the matching view. The collapsed strip uses contextual
  practice text or the submission verdict. The closed-editor button reads
  only the newest saved summary and opens that row. Keep panel contents
  mounted and inert while closed. Use a viewport-aware lower panel with
  independent scrolling and the existing keyboard resizer. Follow UX for
  focus, copy, mobile layout and failure states.
- JudgeResults shares History and SubmissionCases with profiles. Sample
  comparisons are expandable only when public input is present. Practice
  uses pass counts and plain labels. Hide code and reports until opened.

## Verification

Exercise migration and reimport, judge failures, privacy at rest and on both
reads, rename, account isolation, duplicate delivery, cursor boundaries and
failed commits. Verify the UX handoff sequence, file and keyboard actions,
history recovery, responsive layout, focus and public read-only details.
