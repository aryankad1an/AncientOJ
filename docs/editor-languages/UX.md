# Problem editor

Keep the paper and ink panels, thin rules, square controls, mono labels and short eased transitions. In reading mode give the centered statement continuous side rules. The editor slides into view, with immediate resizing while dragging. Omit the site footer here.

| Surface | Reuse and behavior |
| --- | --- |
| ProblemView | PageBar keeps the return link, problem code and editor toggle. SplitPane retains the draft across layout changes. |
| Workbench | FilterBar and SelectField offer C++20, Python 3, Java 17 and Rust. Use the existing upload control. Run and Submit reveal Keys on hover or keyboard focus. |
| Templates | A BarButton opens a Popover. List the built-in starter first and saved names for the selected language below. A labelled TextField saves the current solution. Confirm before discarding edits or deleting a saved entry. Reject duplicate names and surface storage errors inline. |
| CodeEditor | Looks the same on the problem page and in Labs. Quiet vertical guides follow indentation, one per level, and stop short of the code. While the editor is in use the line with the caret is tinted and its number is inverted. Keywords are bold. Comments are italic and, like line numbers, dark enough to read. The accent is kept for numbers and strings, so the caret is ink, and what is escaped in a string is set apart. A library function is marked where it is called, not as a member or a variable. The `&` comes from KaTeX's typewriter face, since Space Mono's reads as an 8. CompletionMenu keeps the selected row in view, distinguishes snippets, local symbols and library members, and stays inside the editor. Ctrl+Space requests suggestions. Arrow keys navigate, Tab or Enter accepts, Escape dismisses. |
| ResultsSheet | Segmented shows Last run and Submissions without a count. Keep the latest attempt expanded, all samples closed. Use Disclosure for submissions and samples. |
| JudgeResults | VerdictMark and metrics remain prominent. Drop the first failure sentence and custom metadata. Expandable rows use a diff icon and CodePane comparisons. Locked rows have no interaction. Custom output remains visible with its input. |

Use the same controls on narrow views. Preserve the last reading position. Respect reduced motion and retain visible focus throughout.
