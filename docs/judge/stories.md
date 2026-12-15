# Stories: The judge (slice 1)

- [x] **JU-1 Crate, front and queue.** Config, models, validation, `Queue` and `Store`, and the three endpoints. *Done when* L1 and `worst`/`finish` (J5) have tests.
- [x] **JU-2 Checkers.** `exact` and `tokens`. *Done when* P3 has tests.
- [x] **JU-3 Sandbox.** cgroup init, `run` with CPU, wall, memory and output limits, and `Outcome`. *Done when* the limits are each tested in the container.
- [x] **JU-4 Languages and worker.** Compile, run every test, classify, publish as it goes. *Done when* J2–J4 have tests for both languages in the container.
- [x] **JU-5 Image and compose.** Dockerfile, the `judge` profile, `test.sh`. *Done when* `judge/test.sh` passes and `docker compose --profile judge up judge` serves `/health`.
- [x] **JU-6 Examples and verification.** `examples/` and `try.py`. *Done when* every example gets the verdict its name says, in both languages.
