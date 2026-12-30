# PRD: Labs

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
> - Publishing has no dialog. The Checks page (`tab=checks`) lists what each
>   section still needs, with a link to it, and publishes once nothing does.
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

## Why
Problems reach the archive only through a seed file an operator loads. Labs is
where a member writes a problem end to end, has the judge prove it works, and
puts it in the problemset. The screens were built before there was a backend;
they keep everything in one browser and fake every run. This makes them real.

## Who
- **Author.** A signed-in member who owns a project.
- **Coauthor.** A member the author credits. They can open and edit the project.
- **Operator.** A member with the existing operator flag. Approves published
  problems.
- **Solver.** Anyone using the problemset.

## Requirements

### Projects
- R1. A signed-in member creates a project with a name. A visitor who opens
  `/labs` is asked to sign in.
- R2. The shelf lists the projects the member owns or coauthors, newest change
  first, each with how many sections are done, when it was started and when it
  was last saved. Each one shows whether it is a draft, published or approved.
- R3. A project can be renamed, duplicated (the copy belongs to whoever made it
  and credits nobody) and removed. Only the owner removes. Removing asks first.
- R4. Every edit is kept in the browser as it is typed, and survives closing
  the page. It reaches the project, and the co-authors, when the author presses
  save. Running the tests and publishing save first. If a save fails, the author
  is told, and the edit is not lost.
- R4a. Several authors can work on a project at once. A save never undoes what
  somebody else saved: changes to different parts are put together, and where
  two changed the same part the one who saves second sees both and picks. An
  open page shows what others save without being reloaded.
- R5. Only the owner and the coauthors can see or change a project. Anyone else
  gets "no project with that id".

### Sections
A project has the sections the screens already have, in this order:
Overview, Statement, Solution, Tests, Validator, Checker, Files. (There are no
constraints: limits are written in the input format.) Each keeps what it does today, and adds:

- S1. **Overview.** Coauthors are picked from real accounts by handle, as the
  blog's mentions are. The organisation can only be one the author is in.
- S2. **Statement.** Unchanged. The preview is the published page.
- S3. **Files.** Pictures are kept with the project in the account, not in the
  browser. The same limits apply: 400 kB a picture, 30 pictures and 1.5 MB a
  project, the same five kinds.
- S4. **Validator.** Optional. A function reads a test and returns whether it is
  valid. Without one the author is warned, and can publish. The declared
  input format is off for now. Its checks stay live as the
  author types. The same checks run again on the server before publishing, so
  a problem cannot be published around them.
- S5. **Solution.** The reference solution can be **run** against every test.
  Each test shows the verdict and the output. The output becomes the expected
  answer for every test that takes its answer from the solution.
- S6. **Tests.**
  - A test script really runs. The judge compiles it, gives it the test's
    seed, and keeps what it prints as the test's input. The same seed always
    gives the same file.
  - When there is a validator, it runs on the judge too, and a test it
    rejects says so.
  - **Build all** runs every script, then the validator, then the solution, in
    that order. It reports test by test.
  - Up to 60 tests, as today.
- S7. **Checker.** A shipped checker or a custom program, as today. The custom
  checker can be tried on the tests: the reference solution's output must
  pass it on every test.
- S8. The programs are written as the functions the starters show, each one
  with nothing in it but the common calls, in comments (a
  generator gets a seeded `rnd`, a validator gets the test on standard
  input, a checker gets the output on standard input and the test's input
  and answer as streams). The
  setter never writes the reading or printing around them.

### Running
- X1. Every program runs on the judge, under the problem's limits for the
  solution, and fixed limits for generators, validators and checkers.
- X2. A program that does not compile says why, with the compiler's message.
- X3. When the judge is not running, the author is told that. Nothing already
  built is lost.

### Publishing
- P1. A project can be published when every section is done (the same rule as
  the shelf's "N of 8 done"), every test has been built, the solution passes
  every test, and the custom checker (if any) accepts the solution's output.
  Otherwise the publish control lists what is missing, each item linking to
  its section.
- P2. Publishing makes the project a problem, under the next free code
  (`AOJ-P006`, `AOJ-P007` …), which waits for approval. The project's owner is
  the author and its coauthors are credited.
- P3. A published problem is judged with the project's own tests and checker,
  including a custom checker, real-number tolerance, integer and yes/no
  comparison.
- P4. Publishing again makes a new version, with the project's current
  statement, tests and checker, under the same code. A problem in the problemset
  stays there as it is, and is judged as it is, until an operator approves the
  new version, which then takes its place. There is one version waiting at most:
  publishing once more replaces it. A problem that is not approved yet is
  replaced itself.
- P5. An author can unpublish their problem, and an operator anybody's. It leaves the problemset list and
  can no longer be run or submitted to. Its page and its past submissions stay
  reachable by link, marked as withdrawn, and a version of it that waits
  is dropped. Publishing again brings it back under the same code, once it is
  approved. The project stays.
- P6. A published problem's pictures are copied with it, so editing or
  removing the project never breaks the published page.

### Approval
- A1. A newly published problem, or a new version of one, **waits**. An
  operator can **approve** it, or take the approval of a problem away. Only
  operators see these controls. They sit on the problem's own page, beside the
  version they are about.
- A2. `/problemset` shows approved problems. A reader who may see something that
  waits has a switch in the filter bar for it. The choice is part of the link,
  like the other filters.
- A3. What waits is seen by the problem's author, its coauthors and the
  operators, and by nobody else: not its page, its pictures, or what was
  submitted to it. They can try out a problem that waits. A new version of an
  approved one is only read: the judge judges the approved one.
- A4. The sample problems the site ships with count as approved.

## Not now
Review comments between operator and author, version history of a project,
interactive problems, a problem's own solution packages (multiple wrong
solutions with expected verdicts), limits per test group, and importing
Polygon packages. Of a problem's versions, only the approved one and the one that
waits are kept.

## Done when
R1–A4 each have tests. In a browser, a member creates a project, writes a
statement, a solution, a scripted test and a written sample,
builds them on the judge, publishes, and solves the new problem from
`/problemset`. An operator approves it, and it is there for everyone.
