# UX: Labs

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
> - The test script and checker editors offer templates. The word is in the
>   accent, since the editor itself starts with an empty function. The default
>   ones are in `data/library.json`, which the help shows too, with their
>   settings as constants at the top. The setter's account keeps up to 30 of
>   their own beside them, for every project. A template replaces the starting
>   code, or another template, at once; it asks before it replaces anything the
>   setter wrote.
> - A section's own button sits on that section's bar, not the project's.

The screens already exist from before the backend (`components/labs/`). This
feature keeps their layout and adds four things: build state on the tests and
the solution, a publish control, the operator's approval, and the
problemset's approved filter. Nothing new is drawn from scratch. Every new
element below is an existing primitive.

## Reuse map

### Shelf (`/labs`)
| Element | Rendered by |
| --- | --- |
| Signed out | `SignInFirst`, as the problem page's editor uses it |
| Labs not running, or the API down | `FeedEmpty` with the refusal's own words and a `BarButton` "try again" |
| Header of a shelf with projects | `PageHead` over the grid `rules`, with "write problem" and a link to the help |
| Loading the shelf | `Loading` |
| Empty shelf, "Start a project" | unchanged (`done` block, `BarButton`) |
| Project rows | `FeedRow`, unchanged, plus the state word in the existing `prj__kind` mono span |
| Write problem | `NewProject`: a `BarButton` with the form in a `Popover` under it |
| Duplicate / remove | `BarButton` / `ConfirmButton`, unchanged. Remove is shown only to the owner |

A row's state word is one of: `draft`, `published` or `withdrawn`. Beside the code
it says `waiting for approval`, `public`, or `public · new version waiting`. A coauthored project adds `with @owner` to its sub line.

### Project (`/labs?project=…`)
| Element | Rendered by |
| --- | --- |
| Project bar, build/preview switch | `PageBar`, `Segmented`, `BarButton`, unchanged |
| Rename | `EditableText`: the name itself, with "click to rename" on hover. Enter saves, Escape cancels |
| Save | `BarButton`, marked in the accent while there is something to save. Ctrl+S and ⌘S do the same |
| Save state | the existing `mono dim plain` span beside the name: "Saved", "Unsaved", "Saving…", or in accent "Not saved" and "Save soon". While there are edits, a `ConfirmButton` discards them |
| A press that takes time | the button itself says so, as every button on the site does: its fill lets go and a signal runs round its frame until the work is done. Its handler hands back a promise, or it is told `busy` |
| Both changed the same part | `Clashes`: a strip under the bar with a `Field` for each part and a `Segmented` of "mine" and "@bob’s". Picking one shows it on the page |
| Publish control | "publish", "publish again" or "publish edits" in the bar, which publishes, or opens the errors if something is left to fix |
| Errors and warnings | `Findings`, twice: an `IconButton` in the bar with a `Count`, there only while its list has something in it, opening a `Popover` with a line for each, from every section, that opens its place. Errors have to be put right before publishing, and are lit. Warnings are about what is optional: a mark of their own, and nothing lit |
| Checks, not ready | `ChecksTab`: a row per section with how many errors and warnings it has, which open their list |
| Checks, ready | `DefList` of what will be published (code or "next free code", tests, samples, checker), and the bar's publish button |
| Published | a `strip` under the bar: `TextLink` to `/problemset/{code}`, the approval word, and `SlideToConfirm` "unpublish" |
| Section rail, panels | each section's mark: ✓ ready, ○ needs work, ! only a warning, which counts as ready |

### Overview
| Element | Rendered by |
| --- | --- |
| Coauthors | `ChipPicker` over accounts, filled by `useMentions`' lookup of handles as you type |
| Organisation | `SelectField`, unchanged, over the organisations you are in |

### Solution
| Element | Rendered by |
| --- | --- |
| Run on every test | `BarButton` "run on the tests" in the section's actions (`SectionActions`) |
| What it got | `JudgeResults`, the same per-test lines a submission shows, inside a `Block` under the editor |

### Tests
| Element | Rendered by |
| --- | --- |
| How all of them stand | `StatusBar`, one narrow line along the foot of the window: "3 of 5 passed", or the step a run is on, then "next failed →" and "run all" at its end. The section has no bar of its own at the top. The word is "run" everywhere; "build" is the service's |
| Help with scripts | a tip on "+ script" with a link to `/help/scripts`. Help in the masthead opens there as well: from any section of a project it opens at the help on that section (`helpAbout`) |
| The strip | `TestStrip`: every test as a square, in a column that scrolls by itself, samples first. Samples are S1, S2 and on, the rest T1, T2 and on, here and wherever a test is named, but for the open test's own bar, which has room for "Sample 1" and "Test 2". Nothing more shows on hover. A square's shape says how its test stands: hatched for no input, dashed for no output, a hatched accent box for an input the validator turned down, filled for a wrong answer, a green edge for a right one. A folded corner is a script. The arrow keys, Home and End move through it, and it keeps the open test in view. A phone has it as one row that scrolls sideways |
| Selecting several | Cmd/Ctrl+click a square, or "select" under the strip, which touch needs. From then on a click selects, or lets go, in place of opening. Shift+click selects a range, Cmd/Ctrl+A all, Escape ends it. The selected ones have a ring and a tint. `TestPicks` stands right beside the last one marked with an arrow to it, one bar: how many are selected, all, download, delete, and a cross. Their words are plain, so they have no hover text. A click on anything else, the cross, "select" again, or Escape ends it. On a phone it is under the row of tests |
| Downloading several | one zip, made in the browser: `T1.in` and `T1.out` for each. What a run made before a later change is left out, and a toast names those tests |
| Deleting several | a `ConfirmButton` whose question counts and names them |
| Next failed | `TextButton` "next failed →" in the line at the foot, there only while another test has failed |
| The result | "running…", "empty", "not run", "changed · run again", the verdict via `VerdictMark` with its time or reason, or what stopped it |
| The open test | `TestPanel`, one at a time: its name and result, with "sample", duplicate and delete, then input (typed or script) beside expected output (from solution or typed). A script stands at the right in a `SplitPane`. The page is the window there and does not scroll: the bars, the strip, the script and the line at the foot keep their places, and only the open test scrolls, inside its own part. In a window under 1001px wide the script goes below the test, and there or in one under 600px tall the page scrolls. Cmd/Ctrl+Enter runs the test. Going from typed to script, the script slides in whole over the right edge and nothing beside it is squeezed (`Glide`) |
| Right or wrong | `StateBox` under the two files: what the checker returned for the solution's output, and a link to it. A wrong one names the checker and shows what the solution printed. So does a right one, where that is not the answer that was typed |
| An input that is not valid | `StateBox` under the two files: what the validator returned, or how it failed, and a link to it |
| No input, or no output | `StateBox` where the file would be, or round the field to type it in |
| Scrolling past code | the wheel moves the page over an editor or an output (`inPage`), until it is clicked into; a long editor says "click to scroll" in its foot. Escape or a click elsewhere gives the wheel back. The problem page's editor and a test's script each fill their own pane, so there the wheel stays with the code |
| A run | `Busy` runs a signal along the line under the test's name, and each running square has one at its foot, a little behind the one before. It is `Sweep`, which the problem page shows while a submission is judged. The test's last result stays until the new one is in, and nothing changes size |
| A script's seed | `TextField` "seed" over the script: "auto" is the test's own, and "random" picks another. `rnd` gives the same values until it changes |
| What a program printed | `DataPane`, as everywhere a test's file is shown: whole when short, otherwise its first 1 kB folded to the pane, "truncated · first 1 kB of 673 kB" under it and a download in its head |
| After an edit | the old output stays, dimmed, and its label reads "from the last run" |
| A crash, a limit or a compile error | the `StateBox` for no input or no output holds the reason, with its first line beside the test's name as well. It stays, dimmed, while the code is put right |
| Any other failure | under the two files: what happened |
| A run that ends badly | also a toast, edged in the accent and shown for 9 seconds: "T4: The test script went over its memory limit of 512 MB", or for several, "3 tests failed." and the first reason. Only for a run started from this page |
| Sample | a `ToggleChip` "sample" by the test's name. On, the test is printed in the statement, and its explanation can be written. A test with a file that would be truncated cannot be one: the chip is off and its tip says why when it is pointed at |
| Adding | "+ typed" and "+ script", `BarButton`s right under the last test, or at the bottom of the window once the strip is long enough to scroll. The new test opens with the caret in it. Duplicate, an `IconButton`, puts a copy after it; a copied script has its own seed |

### Validator
| Element | Rendered by |
| --- | --- |
| Run it on every test | `BarButton on` "run all tests" in the section's bar, off until there is a validator. The bar says "optional, not written" until then |
| The program | `CodeField` with the validator templates, and a `TextLink` to `/help/validators`. How the run went is a `BuildNote`, as in Solution and Checker |

### Checker
| Element | Rendered by |
| --- | --- |
| Try the custom checker | `BarButton` "try on the tests" in the section's actions. Results through `JudgeResults` |

### Statement preview, and the problem page
| Element | Rendered by |
| --- | --- |
| Preview | `ProblemStatement`, unchanged. Pictures now load from the server |
| Waiting mark | `ReviewMark` "waiting" under the title in `ProblemHead` |
| Versions | `Segmented` with links `approved` and `waiting` in `ProblemView`'s `PageBar`, where a new version waits, for its setters and operators |
| Operator's approval | a `ConfirmButton` "approve" or "approved" in the same bar, about the version shown, for operators only |

### Problemset
| Element | Rendered by |
| --- | --- |
| Approved or waiting | `Segmented` with options `approved` and `waiting`, in a `Field` labelled "Show" in the existing `FilterBar`, there only for a reader with something that waits. `approved` is the default and is left out of the link |
| A row that waits | `ReviewMark` under the title: "waiting", or "new version" for an approved problem, whose row opens on that version from the `waiting` list |

## States and copy
- Edits not sent yet: "Unsaved". Saving: "Saving…". Saved: "Saved". Failed: "Not
  saved", and a strip with the reason: "Your edits are not saved. the labs
  service is not running". The edits stay, and save tries again.
- No room in the browser for the edits: "Save soon", and leaving the page asks.
- A co-author saved: a toast "@bob saved this project." with "Your unsaved edits
  are kept on top." if there are any. Both changed the same part: "@bob changed
  what you changed too. Pick whose to keep, then save."
- Tests running: "running the test scripts · 12 of 40". Done: "37 of 40
  passed".
- A refusal from the judge or labs reads as it was said.
- Publishing, not ready: "Before this can be published" heads the list.
- Publishing, done: a toast "Published as AOJ-P006", and the strip appears.
- Unpublish asks "Take AOJ-P006 out of the problemset?", with the detail "The
  project stays. Publishing again brings it back under the same code."

## Responsive
Nothing new changes the layout. The bar's publish button and save state wrap
with the bar's other controls, as they do today.
