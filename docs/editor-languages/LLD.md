# Four-language workbench

## Judge
Extend Lang serialization with java17 and rust. Keep file(), compile() and run(dir) as the only dispatch points. Use Main.java, javac with UTF-8 and annotation processing off, and java with Main on the working-directory classpath. Use a single active processor, serial GC, small initial heap and bounded JVM background threads so startup fits the existing process cap. Use main.rs, rustc with edition 2021 and optimization, then run the sealed main binary. Provide both compilers and runtimes in test and final images. Keep the existing compile budget, per-case cgroup and verdict classification.

## Contracts
Extend judging.LANGUAGES and JUDGED with both identifiers. The existing POST /run and POST /submissions contracts and refusals apply. Use the existing frontend language data for extensions, syntax, indentation and starter text. Reject unknown identifiers. Exercise both languages through the existing example harness and API tests.

## Browser
- Workbench uses Templates in place of the reset button. Read an array of {name, source} from aoj:templates:v1:<language> when opening. Trim names. A blank name, case-insensitive duplicate, empty source, malformed data or failed write must not replace existing data. Confirm destructive actions inline. Apply through the draft hook and clear the filename and judge error.
- Reuse the highlighting tokenizer for completion context. Exclude strings, comments and the active identifier. Rank receiver members, local names, snippet triggers and language vocabulary by match, then proximity. Cap the rendered list. Track replacement bounds and cancel stale picks on movement, language changes or composition. Insert a matched call or indented snippet in one edit and place the cursor inside. Use actual tab widths for popup, guides and decorations.
- Keep guide drawing and line-number work independent of suggestion selection. Constrain the list to the visible scroller. Expand results through the common grid disclosure with deferred children. Hidden rows stay plain. Keep the workbench mounted during pane transitions.

## Verification
Exercise the judge examples in the Linux container and test editor flows with the existing browser and component test infrastructure. Check light and dark palettes, touch widths, keyboard navigation, reduced motion and long buffers.
