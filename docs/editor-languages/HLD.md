# Supporting four judged languages

The existing problem page, API and isolated Linux judge keep their current responsibilities. This extends the language sets of the earlier judge and problemset designs. No persistence or endpoint changes are required.

- **Request path.** The browser sends the selected language and source through the authenticated run or submission endpoint. The API validates the language before queuing. The judge maps the language to a fixed toolchain and launches each test independently. Only the API returns results to the page. It strips all private case contents, including diagnostic streams.
- **Toolchains.** Package a Java 17 JDK and standalone Rust compiler with the judge and its integration tests. Java uses a single entry point, Rust a single source file. No dependency downloads at submission time. Keep the existing compile sandbox, sealed artifacts, CPU, clock, memory, process and output limits. The runtime itself counts toward the problem budget.
- **Browser.** Reuse the four bundled language descriptions. Keep per-language templates in browser storage separate from problem drafts. Suggestions combine those descriptions with local code context. Reuse lexical analysis, bound the result list and avoid servers, downloadable language engines and per-character network calls. Use native CSS transitions and respect reduced motion.
- **Order.** Deploy and exercise the judge first, then the API and page. On rollback withdraw the menu options before reverting the runtime. Existing C++ and Python attempts continue using the same contract.
