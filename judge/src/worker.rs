//! A worker takes one solution at a time: compiles it, runs every test, and
//! reports each test as it lands.

use std::fs;
use std::io;
use std::os::unix::fs::{PermissionsExt, lchown};
use std::panic::{AssertUnwindSafe, catch_unwind};
use std::path::{Path, PathBuf};
use std::sync::Arc;
use std::thread;

use crate::checker::check;
use crate::lang::{COMPILE_LIMITS, Lang};
use crate::model::{CaseResult, CheckerKind, Event, Submit, Verdict};
use crate::sandbox::{self, Cgroups, Exit, Limits, Outcome};
use crate::store::{Queue, Store};

/// How much of a compiler's complaint a solver is shown.
const COMPILE_MESSAGE: usize = 8 * 1024;
/// How much of a test's stdout and stderr goes back with its verdict.
const EXCERPT: usize = 1024;

/// Where a worker judges, and as whom.
pub struct Env<'a> {
    pub cgroups: &'a Cgroups,
    pub work: &'a Path,
    pub uid: u32,
}

pub struct Pool {
    pub queue: Arc<Queue>,
    pub store: Arc<Store>,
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
                    };
                    let store = &pool.store;
                    let id = job.id.as_str();
                    let judged = catch_unwind(AssertUnwindSafe(|| {
                        evaluate(&env, id, &job.submit, &mut |ev| {
                            store.update(id, |s| s.apply(ev))
                        })
                    }));
                    if judged.is_err() {
                        store.update(id, |s| {
                            s.apply(Event::Broken("judge error: the worker failed".into()))
                        });
                    }
                    store.update(id, |s| s.finish());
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
}

fn judge_in(env: &Env, dir: &Path, sub: &Submit, publish: &mut dyn FnMut(Event)) -> io::Result<()> {
    prepare(dir, env.uid, sub)?;
    if let Some(message) = compile(env, dir, sub.language)? {
        publish(Event::CompileError(message));
        return Ok(());
    }
    seal(dir, env.uid)?;

    let argv = sub.language.run(dir);
    let lim = Limits::for_test(sub.time_ms, sub.memory_mb);
    for (id, test) in sub.test_ids().into_iter().zip(&sub.tests) {
        let case = match sandbox::run(
            env.cgroups,
            &argv,
            dir,
            Some(test.input.as_bytes()),
            env.uid,
            &lim,
        ) {
            Ok(out) => classify(id, &out, test.answer.as_bytes(), &lim, sub.checker.kind),
            Err(e) => {
                eprintln!("judge: test {id}: {e}");
                CaseResult {
                    id,
                    verdict: Verdict::RE,
                    ms: 0,
                    memory_kb: 0,
                    message: Some(format!("judge error: {e}")),
                    output: None,
                }
            }
        };
        publish(Event::Case(case));
    }
    Ok(())
}

/// A directory only this worker's uid can write, holding the source.
fn prepare(dir: &Path, uid: u32, sub: &Submit) -> io::Result<()> {
    if dir.exists() {
        fs::remove_dir_all(dir)?;
    }
    fs::create_dir(dir)?;
    fs::write(dir.join(sub.language.file()), &sub.source)?;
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

/// One test's verdict, from how its run ended (LLD `classify`).
pub fn classify(
    id: String,
    out: &Outcome,
    answer: &[u8],
    lim: &Limits,
    kind: CheckerKind,
) -> CaseResult {
    let mut c = CaseResult {
        id,
        verdict: Verdict::AC,
        ms: out.cpu_ms,
        memory_kb: out.memory_kb,
        message: None,
        output: Some(excerpt(&out.stdout, EXCERPT)),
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
    } else if !check(kind, &out.stdout, answer) {
        c.verdict = Verdict::WA;
    }
    c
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
        classify(
            "1".into(),
            out,
            b"3",
            &Limits::for_test(1000, 64),
            CheckerKind::Tokens,
        )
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
}
