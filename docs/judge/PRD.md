# PRD: The judge

## Why
Today the site's verdict is invented: it is a hash of the source text, so an
empty program can be told it failed on test 3. Problemset and Labs both need
a judge that actually runs a solution against a problem's tests and says, test
by test, whether it is right, within that problem's time and memory.

## Who
- **Solver.** Sends a solution to a problem and wants a verdict they can trust,
  test by test, with how long each test took and how much memory it used.
- **Setter** (Labs, a later slice). Runs their reference solution, generator
  and validator on the same judge that solvers face.
- **The site** (Problemset and Labs). Hands solutions to the judge and shows
  what comes back. Nobody reaches the judge directly.

## Requirements

### The queue
- Q1. A solution goes into a queue and is answered with a reference straight
  away. It is never answered with a verdict while it waits.
- Q2. Solutions are judged in the order they arrived. Several can be judged at
  once, up to a configured number. The rest wait.
- Q3. The reference says whether the solution is queued, running or done.
  While it is running, the tests judged so far are already visible.
- Q4. When the queue is full, a new solution is refused with a reason and is
  not lost silently.

### A problem's terms
- P1. Each problem has its own time limit and memory limit. They apply to
  every test of that problem.
- P2. Each problem has several tests. A test is an input and the answer to it.
- P3. Each problem says how an answer is compared:
  - **exact**: the text must match, ignoring only line endings and the
    whitespace at the end of the file;
  - **tokens**: the words must match, whatever whitespace is between them.

### Judging one solution
- J1. A solution is written in C++20 or Python 3. Other languages come later.
- J2. A C++ solution that does not compile gets **CE**, with the compiler's
  message, and no test is run. So does a Python solution with a syntax error.
- J3. A solution that compiles is run against the tests in order. A submission
  stops at the first it fails, and those after it are **SK**, skipped. Each test
  that is run gets exactly one verdict:
  - **AC** the answer is right;
  - **WA** it ran within the limits, and the answer is wrong;
  - **TLE** it used more processor time than the limit, or it waited long
    past the limit without finishing;
  - **MLE** it needed more memory than the limit;
  - **RE** it crashed, exited with a non-zero code, or printed more than
    64 MB, with the reason in a short message.
- J4. Each test reports the processor time used in milliseconds and the peak
  memory in kilobytes. A run stopped at a limit reports the limit.
- J5. The solution's overall verdict is the worst one among its tests, in this
  order: CE, RE, MLE, TLE, WA, AC. It also reports which test failed first,
  and the largest time and memory used on any test.
- J6. A solution cannot read the tests' answers. It cannot reach the network,
  the judge itself, or another solution. Nothing it leaves behind is seen by
  the next one.
- J7. The same solution, judged twice, gets the same verdicts. Time differs only
  by measurement noise.

### Limits on what is sent
- L1. A source file is at most 64 KB. A time limit is 0.1 to 10 seconds. A
  memory limit is 16 to 1024 MB. There are 1 to 100 tests, and their inputs
  and answers together are at most 128 MB. Anything outside these is refused
  with a reason.

## Slices
1. **Slice 1 (this one)**: Q1–Q4, P1–P3, J1–J7, L1. The site sends each
   problem's limits, checker and tests along with the solution. The queue is
   kept in memory, and the judge is tried on its own.
2. Every built-in checker (integers, yes/no, reals within a tolerance) and a
   setter's own checker program. Java 17 and Rust.
3. Hardening J6 against hostile solutions: fork bombs, endless output, system
   calls a solution has no business making.
4. Problems and their tests are stored, so a solution only names its problem.
   The queue survives a restart. The site's run and submit go through the
   judge.
5. The Problemset front end uses the judge.
6. Labs: generators, validators and the reference solution run on the judge,
   and a project is published to the Problemset.

## Done when (slice 1)
J2–J5 and L1 each have tests. On a developer's machine, one command starts the
judge. Then the example problems each get the verdict they were written for:
right, wrong, too slow, too much memory, crashes, and does not compile, in
both languages.
