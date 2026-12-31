# LLD: The judge (slice 1)

The crate lives in `judge/`. Its dependencies are `axum`, `tokio`, `serde`,
`serde_json` and `libc`. Nothing else.

## Endpoints
| Method and path | Does |
| --- | --- |
| `POST /submissions` `Submit` | 202 `{id, status: "queued"}`. Returns 422 `{detail}` when L1 fails, and 503 `{detail}` when the queue is full |
| `GET /submissions/{id}` | 200 `Solution`, or 404 `{detail}` |
| `GET /submissions/{id}/outputs/{n}` | 200, all that was kept of what the `n`th test (from 1) printed, as text; or 404 |
| `DELETE /submissions/{id}/outputs` | 204. Whoever asked for the outputs has taken them |
| `GET /health` | `{status: "ok", queued, workers}` |

JSON fields are camelCase, like `frontend/lib/judge.ts`.

- `Submit = {language: "cpp20"|"python3", source, timeMs, memoryMb,
  checker?: {kind: "exact"|"tokens"}, tests: [{id?, input, answer}],
  keepOutput?, stopAtFailure?}`.
  The checker defaults to `tokens`. A missing test `id` becomes its 1-based
  position. With `stopAtFailure`, the tests after the first that fails are not
  run, and each is a case with the verdict `SK`. The API asks for it for
  submissions, and neither for runs on the samples nor for Labs.
- `Solution = {id, status: "queued"|"running"|"done", language, tests,
  verdict?, message?, failedOn?, ms, memoryKb, cases: [CaseResult]}`.
  `cases` grows while the solution is running. `message` carries the
  compiler's output on CE.
- `CaseResult = {id, verdict, ms, memoryKb, message?, output?, outputBytes}`.
  `output` is the first 1 KB of stdout and `outputBytes` the length of all of
  it. `keepOutput` bytes of each output (16 MB at most, none by default), and
  128 MB of a solution's, are kept apart for `/outputs`, so that polling stays
  small. The oldest go once those of all solutions pass 128 MB a worker. `message` explains an RE, ending with the first
  1 KB of stderr.
- The body limit is 200 MB, which leaves room for JSON escaping on top of L1's
  128 MB.

## Modules
- `config.rs`: `Config::from_env()`. It reads:

  | Variable | Default |
  | --- | --- |
  | `JUDGE_PORT` | 8080 |
  | `JUDGE_WORKERS` | 2 |
  | `JUDGE_QUEUE` | 500 |
  | `JUDGE_KEEP` | 5000 |
  | `JUDGE_WORK` | `/judge/work` |
  | `JUDGE_CGROUP` | `/sys/fs/cgroup` |
  | `JUDGE_RUNNER_UID` | 10002 |

- `model.rs`:
  - `Verdict {AC, WA, TLE, MLE, RE, CE, SK}`.
  - `fn worst(&[Verdict]) -> Verdict`, in the order CE > RE > MLE > TLE > WA
    > AC > SK; `AC` when the list is empty.
  - `Submit`, `TestCase`, `CheckerSpec`, `Solution`, `CaseResult`.
  - `Solution::finish(&mut self)` fills in `verdict`, `failedOn`, `ms` and
    `memoryKb` from `cases`, and sets `status = done`.
- `validate.rs`: `fn validate(&Submit) -> Result<(), String>`, which checks
  L1. The source must be at most 65536 bytes. The time limit is 100–10000 ms,
  the memory limit 16–1024 MB, there are 1–100 tests, and each test's input
  plus answer sum to at most 128 MiB. Test ids are unique.
- `checker.rs`: `fn check(kind, output: &[u8], answer: &[u8]) -> bool`.
  - `exact`: both sides have `\r\n` replaced by `\n`, then trailing
    whitespace at the end of the file removed. After that the bytes must be
    equal.
  - `tokens`: both sides are split on ASCII whitespace, and the tokens must be
    equal one by one, in the same number.
- `store.rs`: `Queue` and `Store`.
  - `Queue`:
    - holds a `Mutex<VecDeque<Job>>` and a `Condvar`, with a capacity;
    - `push(Job) -> Result<(), Full>`;
    - `pop() -> Job` blocks until there is one;
    - `len()`.
  - `Store`:
    - holds a `Mutex<{map: HashMap<String, Solution>, order: VecDeque<String>}>`;
    - `insert`, then evicts the oldest past `keep`;
    - `get(id) -> Option<Solution>` returns a clone;
    - `update(id, FnOnce(&mut Solution))`.
  - Ids are the hex of the epoch milliseconds followed by a 4-hex sequence
    number.
- `lang.rs`:
  - `Lang {Cpp20, Python3}`, each with:
    - `file()`: `main.cpp` or `main.py`;
    - `compile()`: the argv, or none;
    - `run()`: the argv.
  - `cpp20` compiles with `g++ -std=gnu++20 -O2 -pipe -static -DONLINE_JUDGE
    -o main main.cpp`, and runs `./main`.
  - `python3` compiles with `python3 -m py_compile main.py`, and runs
    `python3 main.py`.
  - `COMPILE_LIMITS`: 15 s of CPU, 30 s of wall time, 1024 MB, 64 pids and
    64 MB of output.
- `sandbox.rs`:
  - `Cgroups::init(root) -> io::Result<Cgroups>`:
    1. If `root` is read-only, remount it read-write.
    2. `mkdir root/judge`.
    3. Move every pid in `root/cgroup.procs` there, until it is empty.
    4. Write `+cpu +memory +pids` to `root/cgroup.subtree_control`.
    5. `mkdir root/runs`, and write the same line to its `subtree_control`.

    It is idempotent: a directory that already exists is fine.
  - `Cgroups::group(memory_bytes, pids) -> io::Result<Group>`:
    1. `mkdir runs/r<seq>`.
    2. Write `memory.max`, `memory.swap.max=0`, `memory.oom.group=1` and
       `pids.max`.
  - `Group`:
    - `procs_fd()`;
    - `cpu_usec()`, from `cpu.stat` `usage_usec`;
    - `peak_bytes()`, from `memory.peak`;
    - `oom_kills()`, from `memory.events` `oom_kill`;
    - `kill()`, which writes `1` to `cgroup.kill`.

    `Drop` kills the group, then `rmdir`s it, retrying for up to 100 ms
    while the group still has processes.
  - `struct Limits {cpu_ms, wall_ms, memory_bytes, output_bytes, pids}`. For a
    test: `wall_ms = 2·cpu_ms + 1000`, `output_bytes = 64 MiB`, `pids = 16`.
  - `fn run(cg: &Cgroups, argv, dir, stdin: Option<&[u8]>, uid, &Limits) ->
    io::Result<Outcome>`.
  - `Outcome {exit: Exit::Code(i32)|Signal(i32), cpu_ms, wall_ms, memory_kb,
    oom, cpu_out, wall_out, output_out, stdout: Vec<u8>, stderr: Vec<u8>}`.
    `stderr` keeps its first 64 KB.
  - Between fork and exec, a run also gets a network and System V shared memory
    of its own, and a seccomp filter (`DENIED`) that refuses new namespaces,
    mounts, `ptrace`, `bpf`, `io_uring`, keys and the like. `clone3` answers
    `ENOSYS`, so that libc falls back to `clone`, whose flags can be read.
  - What a killed run leaves behind is reaped by the container's init
    (`init: true` in compose).
- `worker.rs`:
  - `fn spawn(n, queue, store, cfg, cgroups)` starts `n` named threads, each
    running `loop { judge(queue.pop()) }`.
  - `fn judge(job, ...)`:
    1. Create `work/<id>`. `chown` it to the runner, mode 0700, and write
       the source file.
    2. Run `compile()` if there is one. If it does not exit 0, or hits any
       limit, the verdict is **CE**, and the message is the first 8 KB of
       stderr, or `compilation took too long` / `used too much memory`.
    3. Recursively `chown` `work/<id>` to root, with directories at 0755 and
       files at 0644; the `main` binary keeps 0755.
    4. For each test, in order (with `stopAtFailure`, those after a failure
       are SK; once those past a limit have taken a minute
       between them, the rest are TLE with "not run: …"):
       1. Run `run()` with the input as stdin.
       2. Classify the result with `classify(&Outcome, &test, &Limits,
          checker)`.
       3. Push the `CaseResult` with `store.update`.
    5. Call `finish()` and `rm -rf work/<id>`.

    An internal `io::Error` marks the case RE, with the message `judge
    error: …`, and is logged.
  - `fn classify(...) -> CaseResult`:
    1. `output_out` gives RE with "printed more than 64 MB".
    2. `oom` gives MLE, with `memoryKb` at the limit.
    3. `cpu_out`, `wall_out` or `cpu_ms > limit` gives TLE, with `ms` at the
       limit.
    4. A signal gives RE "killed by signal SIGSEGV (11)", plus stderr.
    5. An exit code other than 0 gives RE "exit code N", plus stderr.
    6. `check()` gives AC or WA.
- `main.rs`:
  1. `Config::from_env`.
  2. `Cgroups::init`, which exits with a clear message when it fails.
  3. `worker::spawn`.
  4. Start the `axum` router, with graceful shutdown on SIGTERM.

## `sandbox::run`, step by step
1. Open `cg.group(...)`. Open `procs_fd` with `O_CLOEXEC`.
2. Put stdin in a `memfd_create` file with no path, write the input to it,
   and seek back to 0. Without stdin, use `/dev/null`.
3. Build a `Command`:
   - argv, with `current_dir(dir)`;
   - `env_clear`, then `PATH=/usr/local/bin:/usr/bin:/bin`,
     `LANG=C.UTF-8` and `HOME=dir`;
   - stdout and stderr piped.

   Its `pre_exec` makes async-signal-safe calls only:
   1. `write(procs_fd, "0")`, to join the cgroup.
   2. `setrlimit`:
      - `STACK` = `memory_bytes`;
      - `CPU` soft = ⌈cpu_ms/1000⌉+1 s, hard = soft+1;
      - `FSIZE` = `output_bytes`;
      - `NOFILE` = 64;
      - `CORE` = 0.
   3. `setgroups(0)`, `setgid(uid)`, `setuid(uid)`.
   4. `prctl(PR_SET_NO_NEW_PRIVS)`.
4. Spawn. One reader thread fills stdout up to `output_bytes`. Past that, it
   sets `output_out`, kills the group, and drains the rest. Another reader
   keeps 64 KB of stderr and drains the rest.
5. Take `pidfd_open(pid)`, then loop on `poll(pidfd, 20 ms)`. On a timeout:
   - if `cpu_usec > cpu_ms·1000`, set `cpu_out` and kill the group;
   - if the wall time is past `wall_ms`, set `wall_out` and kill the group.
6. `child.wait()`, then `group.kill()` for any stragglers, then join the
   readers.
7. Read `cpu_usec`, `peak_bytes` and `oom_kills`. Drop the group.

## Container
- `judge/Dockerfile`:
  - `build` stage: `rust:1-trixie`, `cargo build --release`;
  - `test` stage: `build` plus `g++` and `python3`, running `cargo test`;
  - runtime: `debian:trixie-slim` with `g++`, `python3` and the binary,
    running as root (it needs to `setuid` to the runner).
- `compose.yaml`: service `judge` under profile `judge`, so `docker compose up`
  and the live site don't start it before slice 4. It has:
  - `cap_add: [SYS_ADMIN]`, `cgroup: private` and
    `security_opt: [apparmor=unconfined]`;
  - `tmpfs: /judge/work` with `size=512m`, and `read_only: true` for the rest;
  - port `127.0.0.1:${JUDGE_PORT:-8090}:8080`.
- `judge/test.sh` builds the `test` target and runs it with the same
  capabilities as the service.
- `judge/try.py` uses the standard library only. It posts
  `judge/examples/*/` to a running judge, polls, and prints a table. Each
  example directory holds a `problem.json` (limits, checker, tests) and
  solutions named `<expected-verdict>.<cpp|py>`.

## Added while building
- Each worker runs solutions as its own uid (`JUDGE_RUNNER_UID + i`), so two
  solutions judged at once cannot signal or read each other. A sealed
  directory is `root:<that uid's gid>`, with mode 0750; its files are 0640,
  and the binary is 0750.
- Each run gets an empty network namespace (`unshare(CLONE_NEWNET)` in
  `pre_exec`, before `setuid`), so J6 holds already in slice 1.
- `sandbox::lock_shared_dirs()` sets `/tmp`, `/var/tmp`, `/run/lock`, `/dev/shm`
  and `/dev/mqueue` to 1770 at start, so that nothing a solution writes can be
  left there for the next one. `TMPDIR` points at the run's own directory.
