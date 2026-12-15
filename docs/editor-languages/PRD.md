# Editor languages and reusable solutions

Solvers should be able to write, test and submit Java 17 and Rust solutions with the same confidence as C++20 and Python 3. This extends the language scope of Problemset and the judge.

- **Languages.** All four languages support typing, file upload, samples, custom input and full submission. Switching languages preserves the draft for each problem and language. Other languages are refused.
- **Judging.** Compile once per attempt. Report compilation errors before running any tests. Honour the same limits, checking rules and hidden-test privacy for every language. Show verdict, time and peak memory for each executed test.
- **Editing.** Keep typing responsive on modest machines. Indicate indentation and suggest local names, common library operations and snippets in context. Suggestions should be usable from the keyboard and should stay out of the way in comments and strings.
- **Templates.** Save the current solution under a name, reuse it on other problems in that language and remove obsolete templates. Keep the starter available. Protect edited solutions and existing templates against accidental replacement. For this release templates belong to this browser.
- **Acceptance.** A solver can load a saved template, edit it and obtain real results in both added languages. A failed sample stays folded. Custom results have no expected answer. Hidden tests reveal no input, answer, stdout or diagnostics.
