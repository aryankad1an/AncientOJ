# HLD: The judge

A new service, `judge`, written in Rust. It runs in its own Linux container
beside `api` and `db`. Only the API talks to it (from slice 4 on). In slice 1
a developer talks to it directly over a loopback port.

```
api ──HTTP/JSON──▶ judge ─┬─ queue (memory, FIFO, bounded)
                          ├─ N workers, each judging one solution at a time
                          └─ sandbox: one cgroup and one scratch directory per run
```

## Parts
- **HTTP front.** An async Rust server takes JSON:
  - `POST` a solution, which returns its id and queues it;
  - `GET` a solution by id, for its state and its results so far;
  - `GET /health`.

  The front checks PRD L1 before anything is queued.
- **Queue.** In memory and bounded, first in, first out. When it is full, the
  request is refused with 503 (Q4). Results are kept in a bounded map of the
  last few thousand solutions, so they can be polled for after they are done.
  Restarting the judge loses both. Slice 4 makes the queue durable.
- **Workers.** A fixed pool of OS threads; how many is configured, and the
  default is 2. A worker takes one solution, compiles it once, runs its tests
  one after another, and publishes each test's result as it lands (Q3). Tests
  never share a worker with another solution, so a test's timing is only
  disturbed by the other workers.
- **Languages.** A table of how each language compiles and runs. C++20 is
  compiled with g++ at `-O2` to a binary. Python 3 is byte-compiled to check
  its syntax, which is reported as CE, then run with the interpreter. Each
  compile runs in the same sandbox as a test, with fixed, generous limits.
- **Sandbox (one run = one process tree).**
  - **cgroup v2.** Each run gets its own cgroup:
    - `memory.max` is the problem's limit, with no swap. A kill by the OOM
      killer means MLE.
    - `pids.max` keeps a run from forking without end.
    - `cpu.stat` is the processor time, summed over every thread and child.
    - `memory.peak` is the reported memory.
    - The whole group is killed at once (`cgroup.kill`), so nothing survives
      its run.
  - **Unprivileged user.** The process runs as a separate uid that has no
    capabilities and has `no_new_privs` set. It has rlimits on stack, open
    files, core dumps and file size.
  - **Files.** It runs in a fresh scratch directory on tmpfs, which is deleted
    after the run. Input is a file there, opened as stdin. The answer is never
    written anywhere the run can see (J6). stdout and stderr are pipes that
    the worker drains. Past 64 MB of stdout the run is killed (RE), and stderr
    is cut short.
  - **Time.** A watchdog checks the cgroup's CPU time and the wall clock every
    few tens of milliseconds. It kills the run at the CPU limit, or at the
    wall-clock limit for a solution that sleeps or blocks. The wall-clock
    limit is twice the CPU limit plus one second.
- **Checkers.** In-process Rust functions for `exact` and `tokens` (PRD P3).
  Slice 2 adds the other built-ins, plus checker programs run in the sandbox.

## Container
- A multi-stage image: Rust builds the binary, and a slim Debian runtime
  carries `g++`, `python3` and the binary. Nothing else.
- The container needs `CAP_SYS_ADMIN`, a private cgroup namespace and a
  writable cgroup filesystem. On start, the judge:
  1. moves itself into a child cgroup;
  2. turns on the memory, pids and cpu controllers for its subtree;
  3. creates one cgroup per run under it.

  On a host with AppArmor, it also needs the default profile relaxed so it can
  remount `/sys/fs/cgroup` read-write.
- The judge has no network of its own beyond the compose network, and it is
  never published publicly. Its scratch directory is a size-capped tmpfs, and the
  rest of its files are read-only.

## Contract (slice 1)
The request carries what slice 4 will look up by problem:
language, source, time limit in ms, memory limit in MB, checker kind, and the
tests (id, input, answer). The response reuses the site's existing shapes in
`frontend/lib/judge.ts`, so the front end needs no new vocabulary:
- verdict codes AC, WA, TLE, MLE, RE, CE;
- per case: `id`, `verdict`, `ms`, `memoryKb`, `message`;
- per solution: `failedOn`, `ms`, `memoryKb`;
- `status` is added: queued, running or done.

## Decisions
- **Rust, as its own service.** Spawning a process, cgroups and pidfds are
  plain syscalls, and there is no garbage collector to pause next to a
  timed run. A separate container keeps the processes that run untrusted
  code off the API's container.
- **cgroups over rlimits for memory.** `RLIMIT_AS` counts address space that
  is never touched, and it turns an over-limit into a crash (`bad_alloc`)
  rather than MLE. A cgroup limit counts real memory and says why a run died.
- **CPU time over wall time for TLE**, so a busy machine does not fail a
  correct solution. The wall-clock limit only stops a run that sleeps or
  blocks.
- **Stop a submission at its first failure.** The tests after it are skipped, so
  a wrong solution leaves the judge to the next one sooner. A run on the samples
  and a Labs build run every test, so a solver or setter sees the whole picture.
- **Polling over push.** The API polls the judge. Slice 4 may add a callback;
  the shapes stay the same.

## Non-functional
- **Overhead.** Under 50 ms per test on top of the solution's own run.
  Compiling C++ takes about a second.
- **Accuracy.** Time is accurate to the watchdog tick (about 20 ms) above the
  limit. Memory is accurate to a page.
- **Capacity.** The queue is capped at 500 solutions, and the results map at
  5000.
