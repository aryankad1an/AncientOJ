# How the site works

What each page does, where its content comes from, and what happens to a problem
between a setter's first draft and a solver's verdict. The
[root README](../README.md) covers running the site and contributing to it.

## Pages

| Route | What it is |
| --- | --- |
| `/` | Home: featured entries in full, five to a page |
| `/blog` | Entry list, filtered by author and sorted; `?read=` opens entries |
| `/blog/new` | Write an entry: live Markdown with maths, a toolbar, a saved draft |
| `/blog/[code]/edit` | Change an entry of yours |
| `/problemset` | Every approved problem |
| `/problemset/[code]` | One problem, with an editor the judge answers; `?version=waiting` is the version that waits for approval |
| `/labs` | The problems you are making; `?project=ID` opens one, in seven tabs |
| `/edu`, `/orgs` | Under construction, with everything below them; organisations are out of the nav for now |
| `/profile` | Your account: identity, submissions, problems and entries |
| `/profile/[handle]` | Anyone's profile: the same sections, read-only |
| `/inbox` | Alerts: mentions, comments on your entries, replies to you |
| `/inbox/approvals` | For operators: the problems that wait for approval, to read and approve |
| `/inbox/messages` | Your conversations; `/inbox/messages/[handle]` is one of them |
| `/help` | Every guide to solving, writing and setting problems, and a search over them all (`?q=`); `/help/[topic]` is one of them |
| `/status` | Whether the site, the judge and Labs are up |
| `/info` | The licence, the status page and the code, for phones, which have no footer |
| `/signin`, `/signup` | Into an account, and back to where you were |
| `/forgot` | Asks for a link to choose a new password |
| `/reset`, `/confirm` | Where the links in the site's mail lead |
| `/setter` | An old address for Labs, which redirects there |

Every page works in a window of 292 × 271 CSS px or larger. In a smaller one
the site says so and offers safe mode, which shows the nearest size that works,
shrunk to fit. `frontend/lib/window.ts` holds the size and how it was found.
Measure again after changing what is pinned or how a page narrows.

## Where content comes from

The API holds everything a reader sees. `frontend/data/*.json` only describes
how the site works: its navigation, the help pages, its limits, and the
vocabulary of the judge and Labs. The help names a limit by its place in those
files, as `{{limits.comment}}`, so it never says an old one.

A page asks the API for what it shows and nothing more. A list carries each
entry's opening words. The page fetches the entry when you open it, and its
comments when you open those. The blog gets its page and up to five linked
entries in one request, and the inbox checks the session as it reads your
alerts. The [GraphQL guide](graphql.md) explains how to select fields.

`backend/seed/` holds the problems the site comes with, which today is none:
every problem is written in Labs and published from there. One put in the seed
would have its solution, and the inputs and scripts its hidden tests are made
from, in `backend/app/setters/`. The seed also holds the people a problem can
name as its setter. `npm run data:check` checks that every reference
between those files resolves.

Entries, comments and problem statements are written in Markdown, with maths
between `$` signs. `frontend/lib/markdown.ts` parses all of them.

## Judging

The judge runs only as a container, because it needs Linux cgroups. It runs a
submission on its problem's tests in order, up to the first it fails, and skips
the rest. The submission keeps what the code printed on each test that ran. When you open a case, the API reads that test from the problem.
A test can be downloaded only while the original is available.

Runs and submissions wait in a queue the API keeps (`services/turns.py`). Each
member has a line of their own, and the members take turns with one job at a time
each, so nobody can hold up the rest. A member's runs go before their own waiting
submissions. The API gives the judge up to four jobs at once (`judge_at_once` in `config.py`), and
Labs gives it one, whoever's it is.

`run` and `submit` answer at once, and the page asks again until the verdict is in,
showing how many runs go before yours. A submission is saved first, so you can
leave the page. A run lives only in the API's memory, for two minutes after it
finishes, and is lost if the API restarts.

The problem list marks the problems you solved and the ones you tried, and finds
one by its title or code. A problem's page lists up to ten blog entries that
link to it, the most liked first. Problems have no tags for now: Labs has no
field for them.

## Publishing a problem

Publishing a Labs project makes it a problem, under the next free code. It
joins the problemset once an operator approves it. Until then, only its setters
and the operators can see it.

Publishing an approved problem again makes a new version, which also waits for
an operator. In the meantime the problemset keeps the approved version, and the
judge goes on judging it. The problem's setters and the operators can open
either version on its page.

Unpublishing withdraws a problem from the list, and the judge stops judging it.
Its page and submissions stay. If you publish it again, it comes back under the
same code.

## Labs

Labs (`/labs`, `frontend/components/labs/`) is where you write a problem. The
project list includes work you own and work you help write. You can search it by
name, filter by publication status and sort by recent edits, and your filters
are still there when you come back from a project.

| Section | What it holds |
| --- | --- |
| Overview | Title, source (AncientOJ unless set elsewhere first), limits, and the co-authors credited |
| Statement | Statement, input format (with how big each number can be), output format and notes, each in the blog's Markdown editor; pictures can be chosen, pasted or dropped |
| Solution | The reference solution, which answers every test |
| Tests | Samples, tests typed in and tests a script prints, each built on the judge |
| Validator | Optional: a function that reads a test and returns whether it is valid, run on every test |
| Checker | Tokens, reals within a tolerance, or a custom one that reads the output with the input or the answer too |
| Files | The pictures the statement places, named by the reference that places them |

Test scripts, validators and custom checkers can be in any of the four
languages, and can start from a template. The default templates are in
`frontend/data/library.json`, which the editors' "templates" menu and the help
pages both read. An account also keeps up to 30 of its own, for all its
projects.

### Editing and saving

The section list shows which parts are ready; on a phone it opens from the
section's title, the statement's four fields are shown one at a time, and all the
tests are run from the foot of the window. Marks on the project's bar count the
errors left to fix and the warnings, which are about optional parts and don't
stop you publishing. Open either and select a line to go to the section or test
it is about. Switch between **Edit** and **Preview** to see the problem as a
reader would.

Labs keeps your edits in the browser as you type, and sends them to the project
when you press **save** or Ctrl+S. Co-authors can work on a project at the same
time. Labs combines what each of them saves, and where two of them changed the
same thing, the page asks whose to keep.

### Building

The labs service checks a project each time it is saved. It looks for missing
text, a missing sample, empty tests, and pictures the statement places but
doesn't have.

A build runs on the judge, where the problem will be judged. The labs service
wraps each program in a harness that reads its input, then:

1. generates the tests
2. checks them with the validator, if there is one
3. answers them with the reference solution
4. judges that solution with the checker

While a build runs, the page polls for progress without fetching the test files,
and loads the full report when the build finishes. Once every publication check
passes, the owner can publish the problem.

Declaring the input format line by line is switched off for now. Its code is
kept so it can come back.
