# Submission workspace — UX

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

The statement and editor share the upper workspace. **Results** stays at the
bottom of the problem page in both reading and editing modes. A solver can
read a saved solution beside their draft, close the editor, and continue
reviewing the same attempt. Only a saved submission earns a verdict in the
page bar.

## Component reuse map

| Element | Decision | Existing components and responsibility |
| --- | --- | --- |
| Problem list | Adapt | `ProblemTable` and `ProblemRow` omit difficulty and tags. Keep `FilterBar`, `SelectField` and `SortHeader` for remaining choices. |
| Problem navigation | Adapt | `ProblemView` keeps `PageBar`, `BackLink`, `ToggleChip` and `SplitPane`. Wrap `VerdictMark` in `BarButton` for the saved verdict shortcut. |
| Statement | Adapt | `ProblemStatement` keeps `Block` and `ProblemHead` with `UserLink` for the author. Move limits to `DefList` in the existing Constraints `LabelledSection`. |
| Editor tools | Rearrange | `Workbench` groups `Field`, `SelectField`, Upload and `Templates` with both `JudgeAction` controls in its top `FilterBar`. Keep `BarButton`, `Keys`, `DropZones` and `DropZone`. |
| Source | Restyle focus locally | `CodeEditor` retains its gutter, current line, `FindBar`, indentation guides and `CompletionMenu`. |
| Bottom panel | Move and extend | `ResultsSheet` belongs to `ProblemView`, outside both upper panes. Reuse its status button, `Segmented` view switch, `Resizer` and expand/restore control. Use `CollapseButton` for folding. |
| Practice controls | Move | `Segmented` chooses Samples or Custom input inside Runs. Reuse `CustomInput` with `FormRow`, `TextArea` and `TextButton`. |
| Practice history | Extend | `JudgeResults` repeats `RunView` with `Disclosure` for each attempt. Adapt `CaseRow` for plain-language outcomes. Keep `CaseDetail`, `CodePane` and `Peaks` for comparisons and measurements. |
| Saved history on either screen | Share | Extend the existing `History` from `JudgeResults` for both surfaces. Use `Feed`, `FeedRowExpandable`, `Disclosure`, `VerdictMark`, `When` and `FeedMore`. Keep the precise submission time visible. |
| Saved detail | Extend | `SubmissionCases` uses `Peaks`, `CaseRow` and `CaseDetail`. Give hidden tests a static row. Use numbered `CodePane` for read-only source. |
| Profile activity | Adapt | `ProfileView` and `PersonView` retain `ProfileCard`. Place `Segmented` links in a `FilterBar` in `ProfileSections`. Keep `SectionBar`, `PostRow`, `BarLink` and existing blog actions. |
| Waiting, empty and failed reads | Reuse | `Loading`, `FeedEmpty`, `BarButton` and `BarLink`. Use the existing `JudgeResults` alert and status treatment for attempts. Keep `Unreachable` and the site's missing-page treatment for whole-page failures. |

Both history views use the same row and detail layout. No new UI primitive
or design token is needed.

## Three Piles

The problemset has one row, **P002 · Three Piles**. Keep the existing author,
organisation and statistics columns. Close the gap left by the difficulty
column. Remove difficulty from sorting, filters and column switches. Omit the
tag picker, tag switch and tag lines. Old filter links must still lead to
the row. Retired problems have no links or counts.

The page bar holds the return link, P002 and the editor toggle. Inside the
first statement block, show **Three Piles** and the linked handle **aryan**
on the next line. Nothing else goes in that block. After the constraint text,
show **Time limit 1 s** and **Memory limit 256 MB**. Leave the statement,
input, output, samples, notes and source in their existing reading order.

## Solving

Desktop, with Results collapsed after a private run

```text
← Problemset   P002                                                    [Hide editor]
───────────────────────────────┬────────────────────────────────────────────────────
Three Piles                    │ Python 3 ▾  Upload  Templates  Run samples  Submit
aryan                          │ Submitted code and verdicts are public, even
                               │ when a solution fails.
───────────────────────────────┤────────────────────────────────────────────────────
Statement                      │  1   t = int(input())
                               │  2   for _ in range(t):
                               │  3       a, b, c = map(int, input().split())
───────────────────────────────┴────────────────────────────────────────────────────
[Results ▴]   Private run · 1 of 1 sample passed
```

- Keep the language menu, Upload and Templates first. Align **Run samples**
  and **Submit** at the end. Change Run to **Run custom input** when selected,
  even with Results collapsed. Submit stays the sole filled primary action
  and checks the tests in order, up to the first that fails. Keep
  judging controls out of the code area.
- Show the publication notice in the toolbar, wrapping as needed. Associate
  it with Submit and the keyboard shortcut. Repeat it beside the custom input
  shortcuts and on the **Load and submit** drop target before release.
  **Load into editor** and Upload only load code. Keep these actions direct
  without a confirmation dialog, all but **Submit**: its button and its
  shortcut open a question beside the button, answered by a slide.
- The full-width Results strip remains in view below the statement and code.
  First open shows **Runs** with **Samples** selected. Later opens restore
  the last view, height, open attempt and scroll position. The strip shows
  the latest activity with its context, such as “Private run · Output ready”
  or “Submission · WA · Wrong answer”. Initially it says “Results” alone.
- Opening Results gives it roughly half the available height. The upper
  workspace gives up that space so the panel never covers the last code
  line. Keep the divider and **Collapse results** reachable above the
  scrolling content. The panel
  header replaces the collapsed strip. Never show two result bars.
- Run opens Runs. Submit opens Submissions. Show progress immediately above
  previous attempts. While busy, prevent duplicate actions across buttons,
  shortcuts and file drops. Keep editing, browsing and collapsing available.
  Completion updates the attempt in place. If the solver moved elsewhere,
  preserve their focus, scroll, chosen view and collapse state.

## Runs and submissions

Reading mode after choosing a saved verdict

```text
← Problemset   P002                    [WA · Wrong answer]  [Open editor]
─────────────────────────────────────────────────────────────────────────
                              Statement
─────────────────────────────────────────────────────────────────────────
Results    [Runs | Submissions]                       [Expand] [Collapse]
Your submissions for Three Piles
▾ WA · Wrong answer     Three Piles      Python 3      16 Dec 2026  01:42
  First failure · Test 2       Max time 18 ms       Peak memory 9 MB
  Submitted code                                                   [Copy]
  1  …
  Tests                                                     [Show failed]
  ▸ Test 1 · Sample     AC · Accepted                 16 ms          9 MB
    Test 2 · Hidden     WA · Wrong answer             18 ms          9 MB
```

### Runs

Show **Private · This visit only** above the Samples and Custom input
choices. Keep the editable custom input distinct from the input captured
in an earlier run. Offer **Use sample 1** when empty. A blank custom field
means empty input. Changing modes never starts a run or clears typed input.
If the editor is closed, **Open editor** brings back the toolbar with the
selected mode intact.

List every run newest first, with mode, language and time. Open the new
attempt by default. Older attempts remain expandable, including after a
submission. Use the following wording in the strip, history and spoken
feedback. Reserve verdict badges and the word “Accepted” for submissions.

| Situation | Summary | Detail |
| --- | --- | --- |
| Samples pass | “1 of 1 sample passed” | “Sample 1 · Passed” |
| Output differs | “0 of 1 sample passed” | “Sample 1 · Output differs” |
| Custom input runs | “Custom input · Output ready” | Input and Your output. Show “No output” for an empty result. Omit expected output and pass counts. |
| Compilation fails | “Samples · Compilation error” or “Custom input · Compilation error” | Compiler feedback, without a test count |
| Execution fails | Mode and cause, such as “Samples · Time limit exceeded” | Identify the affected sample or custom input and show available measurements. |

Keep sample rows folded initially, including mismatches. Opening one reveals
Input, Expected and Your output. Show custom input and output immediately
inside the open run. Leaving the problem or changing accounts clears private
runs and custom input.

### Submissions

- With the editor closed, show the member's latest **saved** verdict beside
  **Open editor**. A later practice run, pending submission or service error
  leaves that button intact. Omit it for visitors and members without saved
  attempts. Selecting it opens **Results → Submissions**, reveals the newest
  attempt and leaves the editor closed. The accessible name includes the
  full verdict and “Show my submissions for Three Piles”.
- Show **Your submissions for Three Piles**. Rows include the verdict code
  and name, problem, language, local date and time to the second. Newest
  comes first. Open one attempt at a time. **Older submissions** appends
  rows without moving the reader or closing an open detail.
- Show the first failure when applicable, maximum time and peak memory,
  then **Submitted code** with Copy, then test results. Preserve whitespace
  when copying. Opening or copying never replaces a draft. Compilation
  errors retain the code and compiler feedback without an empty test table.
- A test skipped after a failure is a row with its name and “Skipped”, which
  does not open. The summary says how many there are.
- Number tests continuously in the submitted order. “First failure · Test 2”
  matches “Test 2 · Hidden” even when filtered to failures. Samples expand
  for comparison. Hidden rows have only their position, Hidden label,
  verdict and metrics. Omit the chevron, hover treatment and keyboard stop.

## Profiles

Directly below the profile card show exactly **Submissions | Blog entries**.
Default to Submissions on a fresh profile visit. Preserve the selected
activity through Back, Forward and reload. Keep owner controls and the
existing message action where they are.

Show the profile owner's public attempts, including failures, to everyone.
Start with rows folded for scanning. Opening a row reveals the same code
and result as on the problem page. Blog entries retains its count, existing
entry links, author actions and route to all entries. Keep each tab usable
when the other fails.

## Feedback and recovery

| State | Visible response and next action |
| --- | --- |
| Visitor on the problem | “Sign in to run or submit code.” **Sign in** returns to the problem. Keep public profile history readable. |
| No runs | “Choose samples or custom input, then run your code.” |
| No saved attempts | Problem or own profile “You haven’t submitted a solution yet.” Other profile “No submissions yet.” On the profile offer **View problemset**. |
| Reading history or code | “Loading submissions…” or “Loading submission…” in the affected area. Reserve the row position. |
| Read fails | “Couldn’t load submissions.” or “Couldn’t load this submission.” **Try again** retries only that read. Keep loaded rows and code available. |
| Attempt in progress | “Running samples…”, “Running custom input…” or “Judging…” in the active view, with a box for each test that fills once the judge is done with it. |
| File or request refused | Show the specific reason near Upload or in the affected results view. Preserve the draft. For an outdated page offer **Reload**. |
| Judge unavailable | “Judge unavailable. Try again shortly.” Keep earlier results visible. |
| Save failed | “Submission wasn’t saved.” Leave prior history in place. Show no new verdict. |
| Confirmation lost | “Checking whether your submission was saved…” Refresh history before enabling another submission. If still unknown, offer **Check history**. Never resend automatically. |

## Visual and interaction rules

- Keep square panels, `--paper` and `--paper-2` surfaces, `--line` row rules,
  `--line-2` dividers and `--gut` spacing. Use the existing title scale,
  sans body and mono labels. Use `--ink` and `--ink-70` for readable text,
  `--accepted` for AC, and `--accent` with `--accent-ink` for Submit.
- In both themes remove the editor's orange inset edge and any outer
  text-area focus outline. While focused, keep the active-line wash and
  invert the current line number in the gutter using `--ink` and `--paper`.
  Keep the caret visible. Other controls retain the site's focus ring.
- At 1000 CSS pixels and below, start on the statement and switch between
  it and code. Keep Results available in either view. Restore the reading
  position, selection and code scroll when returning. Wrap toolbar actions
  ahead of the publication notice. At phone widths use the short verdict
  with its full accessible name, stack row metadata and comparisons, and
  scroll long code lines within their pane. Keep 44 px touch targets and
  the active field above the on-screen keyboard.
- Keep Ctrl or Command + Enter for Run and add Shift for Submit in code
  and custom input when editing. With the editor closed, these shortcuts
  must never send unseen code. Show `Keys` on focus and hover. Escape
  dismisses the active popup or Find first, then releases code focus.
  Escape within Results collapses it and returns focus to its opener or
  the Results strip if the opener is hidden. The verdict shortcut moves
  focus to the open attempt. Keep focus on the switch when changing views.
  One keystroke closes one layer. Arrow keys resize the focused divider,
  Home resets it. Announce progress and completion once without moving
  focus. Exclude collapsed content from keyboard navigation.
- Use `--fold` with `--ease` for disclosures, immediate resizing while
  dragging and no movement under reduced motion. Check both themes at
  360, 768, 1280 and 1920 CSS pixels.

**Handoff check.** Submit a wrong answer, pass the sample, then close the
editor. The strip reports “Private run · 1 of 1 sample passed” while the
page bar still offers WA. Choosing WA reveals the original code. A later
accepted submission moves AC above WA in both histories. A signed-out
visitor can read both submissions on the profile. The sample run stays private.
