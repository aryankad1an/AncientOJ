# LLD: Labs

> **This is the plan Labs was built from, kept as it was written.** Where it and
> the code differ, the code is right. Since it was written:
>
> - The Overview is a title, a source (AncientOJ unless the problem was set
>   elsewhere first), limits and the co-authors. Tags, difficulty and the
>   organisation are gone: a published problem starts unrated and untagged.
> - Co-authors are one field (`MemberPicker`) that finds members by handle.
> - Every text of the statement is Markdown with maths between `$` signs, in
>   the blog's editor. The LaTeX mode, its parser and `\includegraphics`
>   pictures are gone.
> - Two checkers ship: `wcmp` (tokens) and `rcmp` (reals, within the tolerance
>   the project sets). `ncmp`, `fcmp`, `rcmpN` and `yesno` are gone; the judge
>   still knows `yesno`, for problems published with it.
> - A custom checker reads streams. The submission's output is its standard
>   input, and the test's input and expected output are passed to `check`. It
>   starts out accepting nothing, and is an error until it is written.
>   One saved with `reads` empty still gets the three files as lines. What it
>   accepts is said in the statement, by the setter: the checker has no note.
> - The bar's button publishes: it saves, runs the tests that have changed,
>   then publishes. It asks first, and is answered by a slide. Where
>   something has to be put right it opens the errors: one list, behind a
>   mark on the bar that counts them, with a link from each to its place. The
>   Checks page (`tab=checks`) says which sections are ready, and has the same
>   button.
> - A project is renamed by clicking its name in the bar.
> - A build keeps each test's last result on screen until the new one is in,
>   and marks only the tests it was asked for.
> - The statement's editors take pictures: chosen, pasted or dropped. A large one
>   is compressed in the browser first, and each can be given a width and a
>   height: `![](tree.webp =300x200)`, or one side of it, `=300x`.
> - The Validator section holds one optional function that reads a test on its
>   standard input and says if it is valid. A test it turns down is not answered
>   or judged, and is an error. Nobody has to write one: without it there is a
>   warning. What its editor starts with is not run until it is changed.
> - What the checks find is an error, which has to be put right before
>   publishing, or a warning, about something optional.
> - The declared input format is off for now. Its tab and its check in the
>   build are gone; the code is kept, marked as unused, to come back.
> - A section's own button sits on that section's bar, not the project's.

## labs service (`labs/`, Rust 2024)
Crates: `axum 0.8`, `tokio`, `serde`, `serde_json`, `sqlx 0.8` (postgres,
runtime-tokio, json, chrono, migrate; runtime queries only, no build-time
database), `reqwest` (json, rustls), `chrono`, `base64`, `sha2`, `regex`,
`rand` (ids).

```
src/main.rs        config, pool, migrate, router, serve
src/config.rs      PORT 8081, DATABASE_URL, JUDGE_URL, LABS_KEY
src/api.rs         routes, the caller extractor, errors as {detail}
src/model.rs       the project document, serde, every field defaulted
src/store.rs       SQL
src/rules/         quantities.rs, verify.rs, validate.rs, review.rs (ports of lib/labs and lib/projects/rules)
src/programs.rs    harnesses per kind and language
src/judge.rs       judge client: execute(), submit()
src/build.rs       the build task
migrations/        0001_labs.sql
```

### Tables (schema `labs`)
- `projects`: `id text pk` (10 chars of a-z0-9), `owner_id bigint`, `name
  text`, `kind text`, `doc jsonb`, `revision int`, `saved_by bigint null`, `created_at`, `updated_at
  timestamptz`, `published_code text null`, `published_at timestamptz null`.
  Index on `owner_id`.
- `coauthors`: `project_id` (fk, cascade), `user_id bigint`, `position int`.
  Primary key `(project_id, user_id)`.
- `files`: `id text pk`, `project_id` (fk, cascade), `name text`, `type
  text`, `bytes int`, `w int`, `h int`, `data bytea`, `added date`. Unique
  `(project_id, name)`.
- `builds`: `project_id` (fk, cascade), `test_id text`, `fingerprint text`,
  `input text`, `answer text null`, `output text null` (where the answer is typed), `valid
  bool null`, `fault text null`, `verdict text null`, `message text null`,
  `ms int`, `memory_kb int`, `at timestamptz`. Primary key
  `(project_id, test_id)`.
- `runs`: `project_id pk` (fk, cascade), `state text` (`running`, `done`,
  `failed`), `step text`, `done int`, `of int`, `message text null`,
  `started_at`, `finished_at null`.

On start, any `runs` row still `running` is set `failed` with "the labs
service restarted during the build".

### The document (`model.rs`)
`Doc { meta, doc, format, validator, solution, tests,
checker }`, field for field as `frontend/lib/projects/model.ts`, minus `id,
name, kind, created, updated, files`, and minus `Test.generated`.
`meta.coauthors` is not stored in `doc`. It is read from `coauthors`, as
current handles.

### Caller
`Caller { user: i64, internal: bool }` from `X-Labs-Key` (must equal
`LABS_KEY`, else 401 "not from the API"), `X-Labs-User` (else 401 "sign in
first"), `X-Labs-Internal: 1`. Access, as `role(project, user)`:
owner, coauthor, or none. None is 404 "no project with that id".

### Endpoints
| Method and path | Who | Does |
| --- | --- | --- |
| `GET /health` | anyone | `{status: "ok"}` |
| `GET /projects` | member | `Summary[]`, owned or coauthored, by `updated_at` desc |
| `POST /projects {name, kind}` | member | `Project`, a `blankProject` |
| `GET /projects/{id}` | owner, coauthor, operator | `Project` |
| `PATCH /projects/{id} {revision, name?, meta?, doc?, format?, validator?, solution?, tests?, checker?}` | owner, coauthor | 409 on a stale revision, checked before anything else in the save. Merges the keys given. `meta.coauthors` replaces the coauthors table, and is left out unless the owner changed it. Answers `{revision, updated}` |
| `POST /projects/{id}/duplicate` | owner, coauthor | `Project`, owned by the caller, no coauthors, files copied, not published |
| `DELETE /projects/{id}` | owner | 204 |
| `POST /projects/{id}/files {name, type, data, w, h}` | owner, coauthor | `ProjectFile` with the new revision (no data). `data` is base64. A taken name gets `-2`, `-3` … |
| `GET /projects/{id}/files/{file}` | owner, coauthor, operator | the bytes, with their type |
| `DELETE /projects/{id}/files/{file}` | owner, coauthor | `{revision}` |
| `POST /projects/{id}/build {tests?: string[]}` | owner, coauthor | 202 `Build`. 409 "a build is already running" |
| `GET /projects/{id}/build` | owner, coauthor, operator | `Build`, each file as its start and its length; `?progress=true` leaves out the tests |
| `GET /projects/{id}/build/{test}/{input\|answer\|output}` | owner, coauthor, operator | the whole file, as a download. 404 when the last build left none |
| `GET /projects/{id}/readiness` | owner, coauthor, operator | `{ready, issues: Issue[]}` |
| `GET /projects/{id}/package` | internal, owner | `Package`; 409 "not ready to publish" |
| `GET /projects/{id}/standing` | owner, coauthor, operator | `{revision, built, published}`: what an open page asks to see whether anything is new |

`Summary { id, name, kind, created, updated, title, owner, role, done, of,
published: {code, approved, waiting, withdrawn, edited} | null }`.
`Project { …Summary, revision, savedBy, …Doc, meta.coauthors: string[], files:
ProjectFile[] }`.
`ProjectFile { id, name, type, bytes, w, h, added, url }`, where `url` is
`/api/labs/projects/{id}/files/{file}`.
`Build { state, step, done, of, message, tests: TestBuild[] }`, where
`TestBuild { id, stale, input, inputBytes, answer, answerBytes, output,
outputBytes, valid, fault, verdict, message, ms, memoryKb }`. Each file is its
first `sampleBytes` (1 kB, in `frontend/data/judge.json`).
`Package { owner, coauthors: i64[], code, title,
limits {timeMs, memoryMb}, checker {kind, eps?}, judgedBy, tests:
[{name, sample, input, answer, note}], files: [{name, type, data}] }`.

Refusals are `{detail}`: 401, 404, 409, 413 "the project is over 8 MB",
422 for a document key that does not parse, a bad file, more than 60
tests, or a part longer than `limits` in `labs.json` allows (`limits.rs`), and
409 for a project past the 50 an account keeps or a run once its other projects
hold 512 MB of built tests.

### Rules (`rules/`)
Straight ports, same messages:
`name_list`, `repeat_at`, `base_name`;
`verify_format`;
`validate(input, format) -> Validation`, which also returns
the parsed values field by field (`Parsed`);
`is_starter(kind, code)` against the frames in `frontend/data/labs.json`,
which is copied into the image at build time and read with
`include_str!`; `review(doc, files, refs) -> Vec<Section>` with "files done"
meaning every picture the statement places is in Files; `picture_refs(text,
mode)` with the markdown `![alt](name)` and LaTeX `\includegraphics{name}`
patterns of `lib/markdown.ts` and `lib/latex.ts`.

`readiness(project, builds)` is `review` plus, for every test: built, not
stale, valid, verdict AC; plus at least one sample, and none with a file over
`sampleBytes`: the statement prints a sample whole. Each thing it finds has a
`level`. All of these are errors. That there is no validator is the one
warning, and `ready` counts errors alone.

### Programs (`programs.rs`)
`wrap(kind, lang, code) -> String`:
- generator: reads a `u64` seed from stdin, makes `Rng`, calls
  `generate`. `Rng` has the toolkit's calls in each language (`next`,
  `pick`, `shuffle`, `perm`, `word`; Python subclasses `random.Random` and
  adds `perm`, `word`). C++, Java and Rust use splitmix64.
- validator: stdin is the test's file, as a solution has it. Exit 0 if
  `valid()`, 1 if not.
- checker: stdin is the submission's output, and `input.txt`, `answer.txt` and
  `output.txt` are in its working directory. `check` is passed the input as a
  stream, and the answer as a second one; with `reads` empty it is passed all three files as lines. Exit 0 if `check`, 1 if not.
A test's seed is the one its setter gave it, or else `seed(test_id) -> u64`,
FNV-1a of the id.

### Fingerprint
`sha256` over the canonical JSON of: the test (minus `note`, `sample`),
`solution`, `checker`,
`meta.timeMs`, `meta.memoryMb`. `checker.reads`, the test's `seed` and the
`validator` count only when set, so builds from before them stay good. Stale when it differs from the build row.
The page compares the same things (`termsOf` in `lib/projects/build.ts`), so an
edit marks its tests stale before it is saved; once it is, Labs' answer stands.

### Build (`build.rs`)
`start(project, tests?)` inserts or resets `runs`, then spawns:
1. **generate**: script tests grouped by `(lang, code)`, one `execute` per
   group with every test's seed; written tests take their input as typed.
   Each run gets 10 s, of processor time and by the clock, 512 MB, and 30 MB of
   output. A compile error marks the group's tests "the test script does not
   compile" with the message. The starter script runs like any other, and
   prints nothing. A run that does not exit 0 marks its test with how it ended.
2. **validate**: where the validator is switched on, one `execute` of it over
   every test with a file, with 10 s and 512 MB each. Exit 1 marks the test "the validator returned false"; any other
   ending says how it failed. Neither is answered or judged. One that does not
   compile stops the build.
3. **answer**: one `execute` of the solution, under the project's limits
   and with 30 MB of output.
   Tests answered by the solution take its stdout; others take `expected`.
   Skipped with "no reference solution yet" while the solution is the
   starter.
4. **judge**: one `submit` of the solution with every test that has an
   answer and the project's `judgedBy`. Verdicts and messages land per test.
At most four builds run at once, and the rest wait: each holds its tests' files
in memory. An account can have two of its projects building; a third is refused
with 429. Labs sends the judge one program at a time, whichever build it is for,
so a long build leaves the judge room for the site's runs and submissions. A build always ends, even one that panics. A file with a zero byte
is refused, as the database's text cannot hold one.

The rows of the tests being built are deleted as it starts, so one that breaks
off leaves no old pass to publish, and written once, together, as it ends,
however far it got. Each step bumps `done`. More than 128 MB of inputs and answers
stops the build with "the tests come to more than 128 MB", before the next
script is run.

`judgedBy` is the judge's checker: builtin `wcmp` → `tokens`, `ncmp` →
`ints`, `yesno` → `yesno`, `fcmp` → `exact`, `rcmpN` → `float` with its
`eps`; custom → `{kind: custom, language, source: wrap(checker…)}`.

### Judge client (`judge.rs`)
`execute(lang, source, room, runs) -> Execution`, where `Room {time_ms,
wall_ms?, memory_mb, output_mb}` is what each run may use, and
`submit(…) -> Solution`. POST, then GET after 15 ms and
then less often, down to every 200 ms, for up to 10 minutes.
Transport failure is "the judge is not running; try again shortly".

## judge (`judge/`)
- `model.rs`: `CheckerKind` gains `Ints`, `Yesno`, `Float`, `Custom`;
  `CheckerSpec { kind, eps: Option<f64>, language: Option<Lang>, source:
  Option<String> }`. `Execute { language, source, timeMs, memoryMb,
  wallMs?, outputBytes?, runs: [{id, input}] }`. `Execution { id, status, compile: Option<String>, runs:
  [{id, outcome: ok|tle|mle|re|ole|skipped, exit, signal?, ms, memoryKb,
  stdout, stderr}] }`.
- `validate.rs`: `float` needs `0 < eps < 1`; `custom` needs a language and a
  source of at most 256 KB. `validate_execute`: source at most 256 KB, 1 to
  100 runs, inputs at most 128 MB.
- `checker.rs`: `ints` compares tokens as `i64` (a token that is not one is
  WA); `yesno` compares one token each, case-insensitively, and both must be
  yes or no; `float` accepts `|a − b| ≤ eps·max(1, |b|)`, and otherwise
  compares tokens.
- `worker.rs`: a job is `Submit` or `Execute`. A custom checker is
  compiled into `{dir}/checker` and sealed before the first test. A failure
  is `Broken("the checker does not compile: …")`. After each clean run, the
  three files are written into the checker's directory (root's, readable by
  the worker's group), the checker is run there with `Limits::for_test(10000,
  1024)`, and the files are removed. Exit 0 is AC, 1 is WA, anything else is
  RE "the checker failed: …".
  An execution compiles once and runs each input with its limits, keeping
  stdout whole. A run that prints more than `outputBytes`, or than what is left
  of the execution's 128 MB, is `ole`. Once the runs that went past a limit have
  taken a minute between them, the rest are `skipped`.
- `api.rs`: `POST /executions`, `GET /executions/{id}`. A done execution is
  removed when read; until then only its status is sent. `Store` becomes generic over what it keeps.

## api (`backend/`)
### Migration (next free number after the submissions work)
- `problems`: `source text not null default 'seed'`, `project_id text null`
  (unique), `approved bool not null default true`, `withdrawn bool not null
  default false`, `judged_by jsonb null`.
- `problem_files`: `problem_id` (fk, cascade), `name`, `type`, `data
  bytea`. Primary key `(problem_id, name)`.
- `problem_versions` (0017): what an approved problem becomes once its new version
  is approved. `problem_id` (pk, fk, cascade), `edition`, `title`, `time_ms`,
  `memory_mb`, `checker`, `judged_by`, `doc`, `coauthors bigint[]`, `made_at`. Its
  tests and pictures are in `version_tests` and `version_files`, in the shape of
  `problem_tests` and `problem_files`. What is public never reads these tables.

### Settings
`labs_url` (`LABS_URL`, `http://127.0.0.1:8091`), `labs_key` (`LABS_KEY`,
`dev-labs-key`).

### Gateway (`app/api/labs.py`, `app/services/labs.py`)
`labs.forward(method, path, query, body, content_type, member) -> Response`:
- `/labs/{path:path}` for GET, POST, PATCH, PUT, DELETE; member only;
- headers sent are only `X-Labs-Key`, `X-Labs-User`, and `content-type`;
- `package` and `published` are not forwarded (404);
- labs unreachable → 503 "the labs service is not running; try again
  shortly";
- the status, body and `content-type` come back as they are.

### An operator looking over a problem
An operator may read any project that became a problem, and change nothing:
the reads marked `operator` answer with `role: "viewer"`, and every other call
is a 404, as it is for a stranger. A project never published is its writers'
alone. `problemProject(code)` gives an operator the project behind a problem,
which the problem page links to. It opens in `ProjectView` like any other, inside
`ReadOnly`, which every field and every control that edits minds. A problem that
came with the site has no project: `services/seeded.py` answers for one under its
code, in the same shape, with the solution and the test scripts its setter wrote
(`app/setters/{code}/`), which are what its stored tests are made from.
`python -m app.cli adopt CODE` makes such a problem its author's own project: it is
built in Labs, taken only if the tests come out the same, and marked
`source='adopted'`, which `load_seed` leaves alone.

### Publishing (`app/services/publishing.py`)
`publish(db, member, project_id, PublishIn{doc, revision}) -> ProblemOut`:
1. `labs.internal("GET", f"/projects/{id}/package", member)`; its 404/409
   pass through. A package at another revision is a 409.
2. `doc` is checked: each of `statement, input, output, notes` a list of
   blocks, `origin` a list of spans, 2 MB at
   most in all. An `img` block whose name is not among the package's files is
   422 "the statement places {name}, which is not in Files". Each `img`'s
   `src` becomes `/api/problems/{code}/files/{name}`.
3. In one transaction: the problem with `project_id` (new code
   `AOJ-P{max+1:03}` when there is none), its fields, `approved=false`,
   `source='labs'`; its coauthors; its tests, replaced; its files, replaced.
   Where the problem is approved and not withdrawn, all of that goes to
   `problem_versions` and its tables instead, in place of a version that waited,
   and the problem is left alone.
4. In the same transaction, update `labs.projects` for this owner and
   revision. Set `published_code` and copy the saved timestamp to
   `published_at`. A concurrent edit rolls back publication with 409.
   Each publication has an `edition` above every one before it (`next_edition`).

`unpublish(db, member, project_id)` is the problem's author's to do, or an
operator's, else 403. It sets the problem `withdrawn` and drops a version that
waits. Nothing else is deleted:
submissions point at the problem. Publishing again, which stays its author's
alone, clears `withdrawn` and `approved`. A problem from the seed is a 409: loading the seed
would bring it back. A withdrawn problem is left out of `GET
/problems`, still served by `GET /problems/{code}` with `withdrawn: true`,
and refused by run and submit with 422 "this problem has been withdrawn".

Routes: `POST /labs/projects/{id}/publish`, `DELETE
/labs/projects/{id}/publish`, both declared before the gateway.

### Problems
- `ProblemOut` and `FullProblemOut` gain `approved: bool` and `waiting: bool`:
  whether what is shown is approved, and whether a newer version waits, said only
  to those who may see it.
- `problems.seen_by(reader)`: approved problems; those the reader wrote or is
  credited for; every one for an operator. Every read of a problem, its pictures,
  its entries and the submissions to it goes through it, and answers 404 for the
  rest. A member keeps seeing what they submitted themselves.
- `GET /problems/{code}?version=waiting`, and the same on its files: the version
  that waits, to its author, its coauthors and the operators. Anybody else, or
  where none waits, gets the problem as it is.
- `PUT /problems/{code}/approval {approved, edition}`: the `edition` says which is
  meant, the problem or the version that waits, and an older one is a 409.
  Approving the version that waits moves it into the problem, tests and pictures
  too. Requires an operator, else 403 "only an operator can approve problems".
- `GET /problems/{code}/files/{name}`: the bytes, asked for again each time.
- `load_seed` deletes and upserts only `source='seed'` problems, and refuses
  a seed code a Labs problem holds (409).
- `judging._terms` sends `judged_by` when set; otherwise `{kind}` from
  `checker` for `exact`/`tokens`. Other kinds without `judged_by` keep the
  old refusal.

## web (`frontend/`)
- `lib/api.ts` gains `labs.*` calls for every endpoint above.
- `lib/projects/store.ts`, same exports, now API-backed:
  - `useProjects(): {items, state}` (`state` loading, ready, failed);
  - `useProject(id): {project, state}`;
  - `patchProject(id, patch)` applies locally at once and merges the patch into
    a pending one. 400 ms after the last edit, and when the page goes,
    `lib/projects/drafts.ts` writes it to `localStorage` under the account's
    handle, with the revision it was made on. Nothing is sent;
  - `flush(id)` sends the pending patch, one save at a time. On a 409 it reads
    the project again, merges, and sends once more;
  - `lib/projects/merge.ts` puts both editors' work together by statement field,
    detail and test. Where both changed the same one it gives a `Clash` with
    both sides: `flush` refuses until `choose(id, clash, side)` has settled each;
  - `useSaving(id)` gives `{save, kept, clashes, built}`, `save` being `saved`,
    `unsaved`, `saving` or `{failed: reason}`, and `kept` whether the browser
    had room for the edits;
  - `discard(id)` goes back to what was last saved;
  - an open project asks for its `standing` every 30 seconds while it is on
    screen and on coming back to it, and reads the project only if that is new.
    Other tabs follow the draft through `storage` events;
  - `createProject`, `duplicateProject`, `removeProject`, `attachFile`,
    `detachFile` are async.
- `lib/projects/build.ts`: `useBuild(id)`, polling 200 ms after a start and
  then every 600 ms while `running`; `startBuild(id, tests?)` flushes, looks for a newer save, then posts.
- `lib/projects/rules.ts`: `testInput`, `filledSamples`, `review`,
  `progress`, `toProblem` take the build's `TestBuild` map, for inputs and
  answers. `generated` leaves `Test`.
- `lib/projects/publish.ts`: `publish(id)` flushes, runs the tests that have
  changed, reads the project back, renders `toProblem`, and posts `{doc, revision}`.
  If a co-author saved meanwhile it shows that and stops, so the owner publishes
  only what they have seen.
- `components/labs/`: `Labs` handles signed out, loading, failed; `ProjectView`
  shows the save state and the publish control; `Warnings` lists what is
  left to do; `ChecksTab` says which sections are ready and publishes; `TestsTab`, `TestStrip`, `TestPanel`, `SolutionTab`,
  `CheckerTab` read `useBuild`.
- `ProblemTable`: `show` in the URL (`waiting`, or absent for approved), offered
  to a reader with something that waits; `ProblemRow` and `ProblemHead` mark it;
  `ProblemView` has the two versions in a `Segmented` of links, and gives
  operators the approval.
- `app/labs/[[...rest]]/page.tsx` renders `Labs`. The "TBD in other phases"
  header comes off the files now in use. `/setter` and `/problemset/new`
  stay as redirects.

## Containers
`compose.yaml` gains `labs` (build `./labs` with `frontend/data/labs.json`
in its context, `DATABASE_URL` from `db`, `JUDGE_URL`, `LABS_KEY`; loopback
port `LABS_PORT` 8091), and `api` gains `LABS_URL` and `LABS_KEY`. In
development, `labs` reaches the host's database through
`host.docker.internal`.
