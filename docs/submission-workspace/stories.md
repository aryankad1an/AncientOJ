# Submission workspace — implementation order

> **This is the plan the workspace was built from, kept as it was written.** Where
> it and the code differ, the code is right. Since it was written:
>
> - **Results** holds submissions only. The current one fills the sheet, and a
>   scroll settles on the past ones below it.
> - Runs show in a panel under the code: **run samples** opens it on the samples,
>   **custom input** on an input of the solver's own beside its output. Only the
>   latest run of each is kept.
> - The notice that code and verdicts are public is gone from the page.

Follow the [LLD](LLD.md) and [UX map](UX.md#component-reuse-map) in this order.

1. **SW-1 Catalog.** Publish only unrated Three Piles. Simplify the table,
   statement and limits. Verify old filters, retired links and reimport.
2. **SW-2 Judge boundary.** Distinguish worker failures, enforce stored
   samples and redact hidden cases. Check real program errors still count.
3. **SW-3 Account history.** Migrate, commit submissions exactly once per
   action and expose paged summaries, public detail and confirmation reads.
   Verify isolation, rename, replay, failure and hidden data handling.
4. **SW-4 Shared history and profiles.** Build paged History and read-only
   detail. Add two profile tabs. Check visitors, empty and failed reads.
5. **SW-5 Editor and results.** Lift visit state, move controls and decouple
   Results. Separate practice from public verdicts. Check WA followed by
   a passing sample, collapse, account changes and confirmation recovery.
6. **SW-6 Integration.** Run the available suites, production build, browser
   checks and end-to-end judging. Record any environment limitations.
