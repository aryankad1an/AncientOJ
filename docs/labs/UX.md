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
>   input, and the test's input is passed to `check`; with `reads: "answer"`
>   the expected output is passed too. One saved with `reads` empty still gets
>   the three files as lines.
> - Publishing has no dialog. The Checks page (`tab=checks`) lists what each
>   section still needs, with a link to it, and publishes once nothing does.
> - A project is renamed by clicking its name in the bar.
> - A build keeps each test's last result on screen until the new one is in,
>   and marks only the tests it was asked for.
> - The statement's editors take pictures: chosen, pasted or dropped.
> - Input validation is off for now. Its tab and the build's validate step are
>   gone; its code is kept, marked as unused, to come back.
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
| Loading the shelf | `Loading` |
| Empty shelf, "Start a project" | unchanged (`done` block, `BarButton`) |
| Project rows | `FeedRow`, unchanged, plus the state word in the existing `prj__kind` mono span |
| New project | `NewProject`: a `BarButton` with the form in a `Popover` under it |
| Duplicate / remove | `BarButton` / `ConfirmButton`, unchanged. Remove is shown only to the owner |

A row's state word is one of: `draft`, `published AOJ-P006`, or
`approved AOJ-P006`. A coauthored project adds `with @owner` to its sub line.

### Project (`/labs?project=…`)
| Element | Rendered by |
| --- | --- |
| Project bar, build/preview switch | `PageBar`, `Segmented`, `BarButton`, unchanged |
| Rename | `EditableText`: the name itself, with "click to rename" on hover. Enter saves, Escape cancels |
| Save state | the existing `mono dim plain` span in the bar: "saved as you type", "saving…", or in accent "not saved: {reason}" |
| Publish control | a `BarButton` "publish" (or "publish again") in the bar, opening the Checks page |
| Checks, not ready | `ChecksTab`: a row per section with what it still needs, and "fix" opening it there |
| Checks, ready | `DefList` of what will be published (code or "next free code", tests, samples, checker), and `BarButton on` "publish now" |
| Published | a `strip` under the bar: `TextLink` to `/problemset/{code}`, the approval word, and `ConfirmButton` "unpublish" |
| Section rail, panels | unchanged |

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
| Build all | `BarButton on` "build all" in the section's actions. While running it reads "building 12 of 40" and is disabled |
| A test's line | `TestRow`'s existing line. The status span shows, in order of precedence: "building…", "not built", "stale: edited since the build", the validator's fault in accent, the verdict via `VerdictMark`, or "valid" |
| A build | `Busy` draws a moving line round each test being built. Its last result stays until the new one is in |
| A script's run | the "run" `BarButton` on the editor's bar builds that one test on the judge. The input pane shows the first 64 kB, then "… 1.2 MB in all" |
| Expected answer from the solution | the existing pending line becomes the solution's output in a `pre.pipe__out`, or "build to see what the solution prints" |
| Compile errors | a `strip` with the message in mono, under the editor of the program that failed |

### Checker
| Element | Rendered by |
| --- | --- |
| Try the custom checker | `BarButton` "try on the tests" in the section's actions. Results through `JudgeResults` |

### Statement preview, and the problem page
| Element | Rendered by |
| --- | --- |
| Preview | `ProblemStatement`, unchanged. Pictures now load from the server |
| Unreviewed mark | the mono `dim` word "unreviewed" beside the code in `ProblemHead` |
| Operator's approval | a `ToggleChip` "approved" in `ProblemView`'s `PageBar`, for operators only |

### Problemset
| Element | Rendered by |
| --- | --- |
| Approved or all | `Segmented` with options `approved` and `all`, in a `Field` labelled "Show" in the existing `FilterBar`. `approved` is the default and is left out of the link |
| An unreviewed row | `ProblemRow`'s code cell gains the mono dim "unreviewed" |

## States and copy
- Saving: "saving…". Saved: "saved as you type". Failed: "not saved: the labs
  service is not running". The page keeps the edit and tries again on the
  next one.
- Build in progress: "building 12 of 40". Done: the bar's meta reads "40 tests
  · built" or "40 tests · 3 to fix".
- A refusal from the judge or labs reads as it was said.
- Publishing, not ready: "Before this can be published" heads the list.
- Publishing, done: a toast "Published as AOJ-P006", and the strip appears.
- Unpublish asks "Take AOJ-P006 out of the problemset?", with the detail "The
  project stays. Publishing again brings it back under the same code."

## Responsive
Nothing new changes the layout. The bar's publish button and save state wrap
with the bar's other controls, as they do today.
