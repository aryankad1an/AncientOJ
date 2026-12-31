//! A worker takes one job at a time. A solution is compiled, run on every
//! test and judged, each test reported as it lands; an execution is compiled
//! and run on every input, and what it prints is kept.

use std::fs;
use std::io;
use std::os::unix::fs::{PermissionsExt, lchown};
use std::panic::{AssertUnwindSafe, catch_unwind};
use std::path::{Path, PathBuf};
use std::sync::Arc;
use std::thread;

use crate::checker::check;
use crate::lang::{COMPILE_LIMITS, Lang};
use crate::model::{
    CaseResult, CheckerKind, Ending, Event, Execute, Execution, RunOutput, Solution, Status,
    Submit, TestCase, Verdict,
};
use crate::sandbox::{self, Cgroups, Exit, Limits, Outcome};
use crate::store::{Outputs, Queue, Store, Work};
use crate::validate::MAX_OUTPUTS;

/// How much of a compiler's complaint a solver is shown.
const COMPILE_MESSAGE: usize = 8 * 1024;
/// How much of a test's stdout and stderr goes back with its verdict.
const EXCERPT: usize = 1024;
/// What an execution keeps of everything its runs print, together.
const EXECUTION_OUTPUT: u64 = 128 << 20;
/// How long, by the clock, a program's runs may spend going past their limits
/// before the rest are left out: one that never ends would otherwise hold its
/// worker for every one of its inputs.
const OVERRUN_MS: u64 = 60_000;
/// A checker runs as its worker's uid plus this, so the solution, running as
/// the worker's own, can neither read it nor what it is handed.
const CHECKER_UID: u32 = 50_000;
/// A setter's checker gets the room a helper program does, whatever the problem's limits.
const CHECKER_LIMITS: Limits = Limits {
    cpu_ms: 10_000,
    wall_ms: 20_000,
    memory_bytes: 1024 << 20,
    output_bytes: 1 << 20,
    pids: 16,
};

/// Where a worker judges, and as whom.
#[derive(Clone, Copy)]
pub struct Env<'a> {
    pub cgroups: &'a Cgroups,
    pub work: &'a Path,
    pub uid: u32,
    /// how long runs may go past their limits, together (`OVERRUN_MS`)
    pub overrun_ms: u64,
}

pub struct Pool {
    pub queue: Arc<Queue>,
    pub solutions: Arc<Store<Solution>>,
    pub executions: Arc<Store<Execution>>,
    pub outputs: Arc<Outputs>,
    pub cgroups: Arc<Cgroups>,
    pub work: PathBuf,
    pub base_uid: u32,
}

/// Starts `n` workers. Each runs solutions as its own uid, so two solutions
/// judged at once can neither signal nor read each other.
pub fn spawn(n: usize, pool: Arc<Pool>) {
    for i in 0..n {
        let pool = pool.clone();
        thread::Builder::new()
            .name(format!("worker-{i}"))
            .spawn(move || {
                let uid = pool.base_uid + i as u32;
                loop {
                    let job = pool.queue.pop();
                    let env = Env {
                        cgroups: &pool.cgroups,
                        work: &pool.work,
                        uid,
                        overrun_ms: OVERRUN_MS,
                    };
                    let id = job.id.as_str();
                    match &job.work {
                        Work::Submit(sub) => {
                            let store = &pool.solutions;
                            if sub.keep_output > 0 {
                                pool.outputs.open(id);
                            }
                            let judged = catch_unwind(AssertUnwindSafe(|| {
                                evaluate(&env, id, sub, &mut |ev| match ev {
                                    Event::Printed(text) => pool.outputs.push(id, text),
                                    ev => store.update(id, |s| s.apply(ev)),
                                })
                            }));
                            if judged.is_err() {
                                store.update(id, |s| {
                                    s.apply(Event::Broken("judge error: the worker failed".into()))
                                });
                            }
                            store.finish(id, |s| s.finish());
                        }
                        Work::Execute(ex) => {
                            let store = &pool.executions;
                            let ran = catch_unwind(AssertUnwindSafe(|| {
                                execute(&env, id, ex, &mut |f| store.update(id, f))
                            }));
                            if ran.is_err() {
                                store.update(id, |e| {
                                    e.broken = Some("judge error: the worker failed".into())
                                });
                            }
                            store.finish(id, |e| e.status = Status::Done);
                        }
                    }
                }
            })
            .expect("a worker thread starts");
    }
}

/// Judges one solution, reporting as it goes. Leaves nothing behind in `work`.
pub fn evaluate(env: &Env, id: &str, sub: &Submit, publish: &mut dyn FnMut(Event)) {
    publish(Event::Running);
    let dir = env.work.join(id);
    if let Err(e) = judge_in(env, &dir, sub, publish) {
        eprintln!("judge: {id}: {e}");
        publish(Event::Broken(format!("judge error: {e}")));
    }
    let _ = fs::remove_dir_all(&dir);
    let _ = fs::remove_dir_all(checker_dir(&dir));
}

/// Where a solution's custom checker is built: beside it, never inside it,
/// and as another uid, so the solution cannot read the checker or the answers
/// it is handed.
fn checker_dir(dir: &Path) -> PathBuf {
    let mut name = dir.as_os_str().to_owned();
    name.push(".checker");
    PathBuf::from(name)
}

fn judge_in(env: &Env, dir: &Path, sub: &Submit, publish: &mut dyn FnMut(Event)) -> io::Result<()> {
    prepare(dir, env.uid, sub.language, &sub.source)?;
    if let Some(message) = compile(env, dir, sub.language)? {
        publish(Event::CompileError(message));
        return Ok(());
    }
    seal(dir, env.uid)?;

    let checker = match (&sub.checker.kind, sub.checker.language, &sub.checker.source) {
        (CheckerKind::Custom, Some(lang), Some(source)) => {
            let cdir = checker_dir(dir);
            let as_checker = Env { uid: env.uid + CHECKER_UID, ..*env };
            prepare(&cdir, as_checker.uid, lang, source)?;
            if let Some(message) = compile(&as_checker, &cdir, lang)? {
                // the setter's fault, not the solver's: nothing is judged
                publish(Event::Broken(format!("the checker does not compile:\n{message}")));
                return Ok(());
            }
            seal(&cdir, as_checker.uid)?;
            let argv = lang.run(&cdir);
            Some((cdir, argv))
        }
        _ => None,
    };

    let argv = sub.language.run(dir);
    let lim = Limits::for_test(sub.time_ms, sub.memory_mb);
    let mut room = MAX_OUTPUTS;
    let mut overrun = 0;
    let mut failed = false;
    for (id, test) in sub.test_ids().into_iter().zip(&sub.tests) {
        let left_out = if failed && sub.stop_at_failure {
            Some((Verdict::SK, None))
        } else if overrun >= env.overrun_ms {
            // it is turned down whatever these would have come to
            Some((Verdict::TLE, Some("not run: the solution had already spent too long past its limits".into())))
        } else {
            None
        };
        if let Some((verdict, message)) = left_out {
            publish(Event::Printed("".into()));
            publish(Event::Case(CaseResult::not_run(id, verdict, message)));
            continue;
        }
        let out = sandbox::run(
            env.cgroups,
            &argv,
            dir,
            Some(test.input.as_bytes()),
            env.uid,
            &lim,
        )?;
        let case = classify(id, &out, &lim, &mut |output| match &checker {
            Some((cdir, argv)) => run_checker(env, cdir, argv, test, output),
            None => Ok(if check(&sub.checker, output, test.answer.as_bytes()) {
                Compared::Same
            } else {
                Compared::Differs
            }),
        })?;
        if out.cpu_out || out.wall_out || out.oom || out.output_out {
            overrun += out.wall_ms;
        }
        failed |= case.verdict != Verdict::AC;
        let kept = whole_chars(&out.stdout, sub.keep_output.min(room));
        room -= kept.len();
        // told first, so a case that is there has its output there too
        publish(Event::Printed(String::from_utf8_lossy(kept).into()));
        publish(Event::Case(case));
    }
    Ok(())
}

/// What a comparison of an output with its answer came to.
#[derive(Debug, PartialEq, Eq)]
pub enum Compared {
    Same,
    Differs,
    /// the setter's checker did not answer either way
    Failed(String),
}

/// The setter's checker on one test: the submission's output is its stdin,
/// `input.txt`, `answer.txt` and `output.txt` are beside it, and it exits 0 to
/// accept or 1 to reject.
fn run_checker(env: &Env, cdir: &Path, argv: &[String], test: &TestCase, output: &[u8]) -> io::Result<Compared> {
    let uid = env.uid + CHECKER_UID;
    let files = [
        ("input.txt", test.input.as_bytes()),
        ("answer.txt", test.answer.as_bytes()),
        ("output.txt", output),
    ];
    for (name, data) in files {
        let path = cdir.join(name);
        fs::write(&path, data)?;
        lchown(&path, Some(0), Some(uid))?;
        fs::set_permissions(&path, fs::Permissions::from_mode(0o640))?;
    }
    let out = sandbox::run(env.cgroups, argv, cdir, Some(output), uid, &CHECKER_LIMITS);
    for (name, _) in files {
        let _ = fs::remove_file(cdir.join(name));
    }
    let out = out?;
    Ok(if out.output_out || out.cpu_out || out.wall_out || out.oom || out.cpu_ms > CHECKER_LIMITS.cpu_ms {
        Compared::Failed("the checker failed: it ran past its limits".into())
    } else {
        match out.exit {
            Exit::Code(0) => Compared::Same,
            Exit::Code(1) => Compared::Differs,
            other => {
                let said = excerpt(&out.stderr, EXCERPT);
                let why = format!("the checker failed: {}", ended(other));
                Compared::Failed(if said.trim().is_empty() { why } else { format!("{why}\n{said}") })
            }
        }
    })
}

/// Runs a program on each input and keeps what it prints, reporting each run
/// as it ends. Leaves nothing behind in `work`.
pub fn execute(env: &Env, id: &str, ex: &Execute, update: &mut dyn FnMut(&mut dyn FnMut(&mut Execution))) {
    update(&mut |e| e.status = Status::Running);
    let dir = env.work.join(id);
    if let Err(e) = execute_in(env, &dir, ex, update) {
        eprintln!("judge: {id}: {e}");
        update(&mut |x| x.broken = Some(format!("judge error: {e}")));
    }
    let _ = fs::remove_dir_all(&dir);
}

fn execute_in(
    env: &Env,
    dir: &Path,
    ex: &Execute,
    update: &mut dyn FnMut(&mut dyn FnMut(&mut Execution)),
) -> io::Result<()> {
    prepare(dir, env.uid, ex.language, &ex.source)?;
    if let Some(message) = compile(env, dir, ex.language)? {
        update(&mut |e| e.compile = Some(message.clone()));
        return Ok(());
    }
    seal(dir, env.uid)?;
    let argv = ex.language.run(dir);
    let mut room = EXECUTION_OUTPUT;
    let mut overrun = 0;
    let usual = Limits::for_test(ex.time_ms, ex.memory_mb);
    for run in &ex.runs {
        if overrun >= env.overrun_ms {
            update(&mut |e| e.runs.push(RunOutput::skipped(run.id.clone())));
            continue;
        }
        let lim = Limits {
            output_bytes: ex.output_bytes.unwrap_or(room).min(room).max(1),
            wall_ms: ex.wall_ms.unwrap_or(usual.wall_ms),
            ..usual
        };
        let out = sandbox::run(env.cgroups, &argv, dir, Some(run.input.as_bytes()), env.uid, &lim)?;
        let got = ending(run.id.clone(), &out, &lim);
        room = room.saturating_sub(got.stdout.len() as u64);
        if matches!(got.outcome, Ending::Tle | Ending::Mle | Ending::Ole) {
            overrun += out.wall_ms;
        }
        update(&mut |e| e.runs.push(got.clone()));
    }
    Ok(())
}

/// How one run of an execution ended. An exit code is the program's to give:
/// a validator says no with 1, so only a signal is a crash.
pub fn ending(id: String, out: &Outcome, lim: &Limits) -> RunOutput {
    let (outcome, exit) = if out.output_out {
        (Ending::Ole, None)
    } else if out.oom {
        (Ending::Mle, None)
    } else if out.cpu_out || out.wall_out || out.cpu_ms > lim.cpu_ms {
        (Ending::Tle, None)
    } else {
        match out.exit {
            Exit::Code(c) => (Ending::Ok, Some(c)),
            Exit::Signal(_) => (Ending::Re, None),
        }
    };
    let keep = outcome == Ending::Ok;
    RunOutput {
        id,
        outcome,
        exit,
        signal: match out.exit {
            Exit::Signal(s) if outcome == Ending::Re => Some(signal_name(s)),
            _ => None,
        },
        ms: out.cpu_ms,
        memory_kb: out.memory_kb,
        stdout: if keep { String::from_utf8_lossy(&out.stdout).into_owned() } else { String::new() },
        stderr: both_ends(&out.stderr, EXCERPT),
    }
}

/// A directory only this worker's uid can write, holding the source.
fn prepare(dir: &Path, uid: u32, lang: Lang, source: &str) -> io::Result<()> {
    if dir.exists() {
        fs::remove_dir_all(dir)?;
    }
    fs::create_dir(dir)?;
    fs::write(dir.join(lang.file()), source)?;
    lchown(dir, Some(uid), Some(uid))?;
    fs::set_permissions(dir, fs::Permissions::from_mode(0o700))
}

/// `None` when it compiled, or the reason it did not.
fn compile(env: &Env, dir: &Path, lang: Lang) -> io::Result<Option<String>> {
    let out = sandbox::run(
        env.cgroups,
        &lang.compile(),
        dir,
        None,
        env.uid,
        &COMPILE_LIMITS,
    )?;
    if out.cpu_out || out.wall_out {
        return Ok(Some("compilation took too long".into()));
    }
    if out.oom {
        return Ok(Some("compilation used too much memory".into()));
    }
    if out.exit == Exit::Code(0) && !out.output_out {
        return Ok(None);
    }
    let said = excerpt(&out.stderr, COMPILE_MESSAGE);
    Ok(Some(if said.trim().is_empty() {
        format!("the compiler {}", ended(out.exit))
    } else {
        said
    }))
}

/// After compiling, the solution can read and run what it built, but change
/// nothing: root owns it all, and only this worker's group may read it.
fn seal(dir: &Path, uid: u32) -> io::Result<()> {
    for entry in fs::read_dir(dir)? {
        let entry = entry?;
        let path = entry.path();
        let kind = entry.file_type()?;
        if kind.is_symlink() {
            fs::remove_file(&path)?;
            continue;
        }
        if kind.is_dir() {
            seal(&path, uid)?;
            continue;
        }
        lchown(&path, Some(0), Some(uid))?;
        let runnable = entry.metadata()?.permissions().mode() & 0o100 != 0;
        let mode = if runnable { 0o750 } else { 0o640 };
        fs::set_permissions(&path, fs::Permissions::from_mode(mode))?;
    }
    lchown(dir, Some(0), Some(uid))?;
    fs::set_permissions(dir, fs::Permissions::from_mode(0o750))
}

/// The start of `b`, at most `n` bytes, cut at a line where it can be; an
/// ellipsis line says that the rest was left out.
fn excerpt(b: &[u8], n: usize) -> String {
    if b.len() <= n {
        return String::from_utf8_lossy(b).into_owned();
    }
    let cut = b[..n].iter().rposition(|&c| c == b'\n').filter(|&i| i > 0).unwrap_or(n);
    format!("{}\n…", String::from_utf8_lossy(&b[..cut]))
}

/// `b`, or, past `n` bytes, its two ends: some languages say what went wrong
/// first, and some last.
fn both_ends(b: &[u8], n: usize) -> String {
    if b.len() <= n {
        return String::from_utf8_lossy(b).into_owned();
    }
    let tail = &b[b.len() - n / 2..];
    let tail = tail.iter().position(|&c| c == b'\n').map_or(tail, |i| &tail[i + 1..]);
    format!("{}\n{}", excerpt(&b[..=n / 2], n / 2), String::from_utf8_lossy(tail))
}

/// The start of `b`, at most `n` bytes, not ending inside a character.
fn whole_chars(b: &[u8], n: usize) -> &[u8] {
    if b.len() <= n {
        return b;
    }
    let mut end = n;
    while end > 0 && n - end < 3 && b[end] & 0xC0 == 0x80 {
        end -= 1;
    }
    &b[..end]
}

fn signal_name(s: i32) -> &'static str {
    match s {
        libc::SIGSEGV => "SIGSEGV",
        libc::SIGABRT => "SIGABRT",
        libc::SIGFPE => "SIGFPE",
        libc::SIGBUS => "SIGBUS",
        libc::SIGILL => "SIGILL",
        libc::SIGKILL => "SIGKILL",
        libc::SIGPIPE => "SIGPIPE",
        libc::SIGTERM => "SIGTERM",
        libc::SIGXCPU => "SIGXCPU",
        libc::SIGXFSZ => "SIGXFSZ",
        _ => "signal",
    }
}

fn ended(exit: Exit) -> String {
    match exit {
        Exit::Code(c) => format!("exit code {c}"),
        Exit::Signal(s) => format!("killed by signal {} ({s})", signal_name(s)),
    }
}

/// One test's verdict, from how its run ended (LLD `classify`); a run that
/// ended cleanly is judged by `compare`.
pub fn classify(
    id: String,
    out: &Outcome,
    lim: &Limits,
    compare: &mut dyn FnMut(&[u8]) -> io::Result<Compared>,
) -> io::Result<CaseResult> {
    let mut c = CaseResult {
        id,
        verdict: Verdict::AC,
        ms: out.cpu_ms,
        memory_kb: out.memory_kb,
        message: None,
        output: Some(excerpt(&out.stdout, EXCERPT)),
        output_bytes: out.stdout.len() as u64,
    };
    let crashed = |c: &mut CaseResult, why: String| {
        c.verdict = Verdict::RE;
        let said = excerpt(&out.stderr, EXCERPT);
        c.message = Some(if said.trim().is_empty() {
            why
        } else {
            format!("{why}\n{said}")
        });
    };

    if out.output_out {
        c.verdict = Verdict::RE;
        c.message = Some(format!("printed more than {} MB", lim.output_bytes >> 20));
    } else if out.oom {
        c.verdict = Verdict::MLE;
        c.memory_kb = lim.memory_bytes / 1024;
    } else if out.cpu_out || out.wall_out || out.cpu_ms > lim.cpu_ms {
        c.verdict = Verdict::TLE;
        c.ms = lim.cpu_ms;
    } else if out.exit != Exit::Code(0) {
        crashed(&mut c, ended(out.exit));
    } else {
        match compare(&out.stdout)? {
            Compared::Same => {}
            Compared::Differs => c.verdict = Verdict::WA,
            Compared::Failed(why) => {
                c.verdict = Verdict::RE;
                c.message = Some(why);
            }
        }
    }
    Ok(c)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn outcome() -> Outcome {
        Outcome {
            exit: Exit::Code(0),
            cpu_ms: 30,
            wall_ms: 35,
            memory_kb: 2048,
            oom: false,
            cpu_out: false,
            wall_out: false,
            output_out: false,
            stdout: b"3\n".to_vec(),
            stderr: vec![],
        }
    }

    fn verdict(out: &Outcome) -> CaseResult {
        let spec = crate::model::CheckerSpec::default();
        classify("1".into(), out, &Limits::for_test(1000, 64), &mut |o| {
            Ok(if check(&spec, o, b"3") { Compared::Same } else { Compared::Differs })
        })
        .unwrap()
    }

    #[test]
    fn a_kept_output_never_ends_inside_a_character() {
        assert_eq!(whole_chars("aé".as_bytes(), 3), "aé".as_bytes());
        assert_eq!(whole_chars("aéb".as_bytes(), 2), b"a");
        assert_eq!(whole_chars("a😀b".as_bytes(), 4), b"a");
        // what is not text is cut where it is
        assert_eq!(whole_chars(&[0x80; 9], 6).len(), 3);
    }

    #[test]
    fn an_excerpt_that_leaves_something_out_ends_at_a_line_and_says_so() {
        assert_eq!(excerpt(b"ab\ncd\nef", 8), "ab\ncd\nef");
        assert_eq!(excerpt(b"ab\ncd\nef", 7), "ab\ncd\n…");
        assert_eq!(excerpt(b"abcdefgh", 4), "abcd\n…");
    }

    #[test]
    fn output_over_the_cap_is_re_even_when_the_answer_matches() {
        let c = verdict(&Outcome {
            output_out: true,
            ..outcome()
        });
        assert_eq!(c.verdict, Verdict::RE);
        assert_eq!(c.message.as_deref(), Some("printed more than 64 MB"));
    }

    #[test]
    fn an_oom_kill_is_mle_at_the_limit_not_re() {
        let c = verdict(&Outcome {
            oom: true,
            exit: Exit::Signal(libc::SIGKILL),
            ..outcome()
        });
        assert_eq!((c.verdict, c.memory_kb), (Verdict::MLE, 64 * 1024));
    }

    #[test]
    fn a_run_past_the_clock_is_tle_at_the_limit() {
        let c = verdict(&Outcome {
            wall_out: true,
            exit: Exit::Signal(libc::SIGKILL),
            cpu_ms: 3,
            ..outcome()
        });
        assert_eq!((c.verdict, c.ms), (Verdict::TLE, 1000));
    }

    #[test]
    fn a_finished_run_over_the_cpu_limit_is_still_tle() {
        let c = verdict(&Outcome {
            cpu_ms: 1001,
            ..outcome()
        });
        assert_eq!(c.verdict, Verdict::TLE);
    }

    #[test]
    fn a_crash_is_re_with_the_signal_and_stderr() {
        let c = verdict(&Outcome {
            exit: Exit::Signal(libc::SIGSEGV),
            stderr: b"boom".to_vec(),
            ..outcome()
        });
        assert_eq!(c.verdict, Verdict::RE);
        assert_eq!(
            c.message.as_deref(),
            Some("killed by signal SIGSEGV (11)\nboom")
        );
    }

    #[test]
    fn a_non_zero_exit_is_re_even_with_the_right_answer() {
        let c = verdict(&Outcome {
            exit: Exit::Code(3),
            ..outcome()
        });
        assert_eq!(
            (c.verdict, c.message.as_deref()),
            (Verdict::RE, Some("exit code 3"))
        );
    }

    #[test]
    fn a_clean_run_is_judged_by_the_checker() {
        assert_eq!(verdict(&outcome()).verdict, Verdict::AC);
        let wrong = Outcome {
            stdout: b"4\n".to_vec(),
            ..outcome()
        };
        assert_eq!(verdict(&wrong).verdict, Verdict::WA);
    }

    #[test]
    fn a_checker_that_fails_is_re_with_its_reason() {
        let c = classify("1".into(), &outcome(), &Limits::for_test(1000, 64), &mut |_| {
            Ok(Compared::Failed("the checker failed: exit code 3".into()))
        })
        .unwrap();
        assert_eq!((c.verdict, c.message.as_deref()), (Verdict::RE, Some("the checker failed: exit code 3")));
    }

    #[test]
    fn an_execution_keeps_an_exit_code_and_counts_only_a_signal_as_a_crash() {
        let lim = Limits::for_test(1000, 64);
        let said = |out: Outcome| {
            let r = ending("t".into(), &out, &lim);
            (r.outcome, r.exit, r.stdout)
        };
        assert_eq!(said(outcome()), (Ending::Ok, Some(0), "3\n".into()));
        assert_eq!(said(Outcome { exit: Exit::Code(1), ..outcome() }), (Ending::Ok, Some(1), "3\n".into()));
        assert_eq!(said(Outcome { exit: Exit::Signal(libc::SIGSEGV), ..outcome() }), (Ending::Re, None, String::new()));
        assert_eq!(said(Outcome { output_out: true, ..outcome() }), (Ending::Ole, None, String::new()));
        assert_eq!(said(Outcome { cpu_ms: 1001, ..outcome() }), (Ending::Tle, None, String::new()));
    }
}
