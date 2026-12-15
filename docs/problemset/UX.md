# UX: Problemset on the real judge

Every screen already exists from before the backend. This feature wires them
up and does not add any new components.

## Reuse map
| Element | Rendered by |
| --- | --- |
| List page, filters, sort, column toggles | `ProblemTable` (FilterBar, SelectField, TagPicker, SortHeader, ToggleChip) |
| A row | `ProblemRow` |
| Problem page, editor pane | `ProblemView` (PageBar, SplitPane, ToggleChip) |
| Statement and its head | `ProblemStatement`, `ProblemHead` |
| Editor, language, run and submit | `Workbench` (FilterBar, BarButton, SelectField, CodeEditor) |
| Results | `ResultsSheet` and `JudgeResults` (VerdictMark, CodePane) |
| Errors (sign in, judge down, checker not supported) | the results sheet's existing `error` line |
| API down while a page is built | `Unreachable` |
| No such problem | the site's `not-found` |

## Changes in behaviour
- The language menu offers C++20 and Python 3 only.
- The "in progress" titles and the "judging is in progress" status go,
  because the judge is ready.
- A refusal from the API reads in the sheet as it was said. For example:
  "sign in first", "the judge is not running; try again shortly", or "this
  problem's checker (real numbers) is not on the judge yet".
