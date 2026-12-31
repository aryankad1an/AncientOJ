//! What Labs asks of the judge, with real programs: an execution keeps what
//! each run prints, and a setter's checker decides each test.

mod common;

use judge::model::{Ending, Event, Execute, Execution, RunInput, Solution, Status, Submit, Verdict};
use judge::store::new_id;
use judge::worker::{Env, evaluate, execute};
use serde_json::json;

fn env() -> Env<'static> {
    // leaked: the tests share one scratch root for as long as they run
    let work: &'static std::path::Path = Box::leak(common::work().into_boxed_path());
    Env {
        cgroups: common::cgroups(),
        work,
        uid: common::UID,
        overrun_ms: 60_000,
    }
}

fn executed_in(env: &Env, ex: &Execute) -> Execution {
    let id = new_id();
    let mut e = Execution::new(id.clone());
    execute(env, &id, ex, &mut |f| f(&mut e));
    e
}

fn executed(ex: &Execute) -> Execution {
    executed_in(&env(), ex)
}

#[test]
fn a_program_that_never_ends_is_not_run_on_every_input() {
    // a run that waits is stopped after two seconds or three: far past what one that ends takes, on any machine
    let env = Env { overrun_ms: 2500, ..env() };
    let source = "import time\nif input() == 'wait': time.sleep(30)\nprint('fine')\n";
    let inputs = ["go", "wait", "wait", "go"];
    let e = executed_in(&env, &Execute {
        language: judge::lang::Lang::Python3,
        source: source.into(),
        time_ms: 1000,
        memory_mb: 64,
        wall_ms: Some(2000),
        output_bytes: None,
        runs: (0..4).map(|i| RunInput { id: i.to_string(), input: format!("{}\n", inputs[i]) }).collect(),
    });
    let got: Vec<_> = e.runs.iter().map(|r| r.outcome).collect();
    assert_eq!(got, [Ending::Ok, Ending::Tle, Ending::Tle, Ending::Skipped]);

    let sub: Submit = serde_json::from_value(json!({
        "language": "python3", "source": source, "timeMs": 1000, "memoryMb": 64,
        "tests": (["go", "wait", "go"].map(|input| json!({"input": input, "answer": "fine"}))),
    }))
    .unwrap();
    let mut cases = Vec::new();
    evaluate(&env, &new_id(), &sub, &mut |ev| {
        if let Event::Case(c) = ev {
            cases.push(c);
        }
    });
    let got: Vec<_> = cases.iter().map(|c| c.verdict).collect();
    assert_eq!(got, [Verdict::AC, Verdict::TLE, Verdict::TLE]);
    assert!(cases[2].message.as_deref().is_some_and(|m| m.starts_with("not run")));
}

#[test]
fn tests_after_a_failure_are_left_out_only_when_asked() {
    let judged = |stop: bool| {
        let sub: Submit = serde_json::from_value(json!({
            "language": "python3", "source": "print(input())", "timeMs": 2000, "memoryMb": 64, "stopAtFailure": stop,
            "tests": (["a", "x", "a", "x"].map(|input| json!({"input": input, "answer": "a"}))),
        }))
        .unwrap();
        let mut s = Solution::new(new_id(), sub.language, sub.tests.len());
        let mut printed = 0;
        evaluate(&env(), &s.id.clone(), &sub, &mut |ev| {
            printed += matches!(ev, Event::Printed(_)) as usize;
            s.apply(ev)
        });
        s.finish();
        // an output for every case, as they are asked for by number
        assert_eq!((printed, s.verdict, s.failed_on), (4, Some(Verdict::WA), Some(2)));
        s.cases.iter().map(|c| c.verdict).collect::<Vec<_>>()
    };
    use Verdict::{AC, SK, WA};
    assert_eq!(judged(true), [AC, WA, SK, SK]);
    assert_eq!(judged(false), [AC, WA, AC, WA]);
}

#[test]
fn an_execution_runs_every_input_and_keeps_all_it_printed() {
    let ex = Execute {
        language: judge::lang::Lang::Python3,
        source: "import sys\nn = int(input())\nprint(*range(n))\nsys.exit(n % 2)\n".into(),
        time_ms: 2000,
        memory_mb: 256,
        wall_ms: None,
        output_bytes: None,
        runs: ["3", "4", "200000"]
            .iter()
            .enumerate()
            .map(|(i, n)| RunInput { id: format!("r{i}"), input: format!("{n}\n") })
            .collect(),
    };
    let e = executed(&ex);
    assert_eq!((e.compile.as_deref(), e.broken.as_deref()), (None, None));
    let got: Vec<_> = e.runs.iter().map(|r| (r.id.as_str(), r.outcome, r.exit)).collect();
    assert_eq!(got, [("r0", Ending::Ok, Some(1)), ("r1", Ending::Ok, Some(0)), ("r2", Ending::Ok, Some(0))]);
    assert_eq!(e.runs[0].stdout, "0 1 2\n");
    // all of it, not an excerpt
    assert_eq!(e.runs[2].stdout.split(' ').count(), 200_000);
}

#[test]
fn an_execution_that_does_not_compile_runs_nothing_and_says_why() {
    let ex = Execute {
        language: judge::lang::Lang::Cpp20,
        source: "int main( {".into(),
        time_ms: 1000,
        memory_mb: 256,
        wall_ms: None,
        output_bytes: None,
        runs: vec![RunInput { id: "a".into(), input: String::new() }],
    };
    let e = executed(&ex);
    assert!(e.compile.is_some_and(|m| m.contains("error")));
    assert!(e.runs.is_empty());
}

#[test]
fn each_way_past_an_execution_s_limits_is_told_apart_and_the_rest_still_run() {
    let ex = Execute {
        language: judge::lang::Lang::Python3,
        source: r#"
import os, sys, time
what = input()
if what == "sleep": time.sleep(30)
if what == "print": print("7" * (3 << 20))
if what == "grow": b = b"x" * (200 << 20)
if what == "crash": os.abort()
if what == "raise":
    print("7" * 5000, file=sys.stderr)
    raise ValueError("no such size")
print("fine")
"#
        .into(),
        time_ms: 1000,
        memory_mb: 64,
        // only the one that sleeps for 30 s gets here, however slow the machine
        wall_ms: Some(5000),
        output_bytes: Some(2 << 20),
        runs: ["sleep", "print", "grow", "crash", "raise", "nothing"]
            .iter()
            .map(|w| RunInput { id: w.to_string(), input: format!("{w}\n") })
            .collect(),
    };
    let e = executed(&ex);
    let got: Vec<_> = e.runs.iter().map(|r| (r.id.as_str(), r.outcome, r.exit, r.signal)).collect();
    assert_eq!(got, [
        ("sleep", Ending::Tle, None, None),
        ("print", Ending::Ole, None, None),
        ("grow", Ending::Mle, None, None),
        ("crash", Ending::Re, None, Some("SIGABRT")),
        ("raise", Ending::Ok, Some(1), None),
        ("nothing", Ending::Ok, Some(0), None),
    ]);
    // the last line of a long complaint is the one that says why
    assert!(e.runs[4].stderr.ends_with("ValueError: no such size\n"), "{}", e.runs[4].stderr);
    assert_eq!(e.runs[5].stdout, "fine\n");
}

fn judged(checker: serde_json::Value, outputs: &str) -> Solution {
    let sub: Submit = serde_json::from_value(json!({
        "language": "python3",
        "source": format!("print({outputs:?}[int(input())])"),
        "timeMs": 1000,
        "memoryMb": 256,
        "checker": checker,
        "tests": [
            {"id": "0", "input": "0", "answer": "4"},
            {"id": "1", "input": "1", "answer": "4"},
            {"id": "2", "input": "2", "answer": "4"},
        ],
    }))
    .unwrap();
    let id = new_id();
    let mut s = Solution::new(id.clone(), sub.language, sub.tests.len());
    evaluate(&env(), &id, &sub, &mut |ev: Event| s.apply(ev));
    s.finish();
    s
}

/// Accepts an even number that the answer is a multiple of, crashes on "x".
/// The output is on its stdin as well as in the file beside it.
const EVEN: &str = "import sys\n\
inp, ans, out = (open(f).read().split() for f in ('input.txt', 'answer.txt', 'output.txt'))\n\
if sys.stdin.read().split() != out: sys.exit(7)\n\
if out == ['x']: sys.exit(5)\n\
sys.exit(0 if int(out[0]) % 2 == 0 and int(ans[0]) % int(out[0]) == 0 else 1)\n";

#[test]
fn a_custom_checker_accepts_rejects_and_fails_by_its_exit_code() {
    let s = judged(json!({"kind": "custom", "language": "python3", "source": EVEN}), "2x3");
    assert_eq!(s.status, Status::Done);
    let got: Vec<_> = s.cases.iter().map(|c| c.verdict).collect();
    assert_eq!(got, [Verdict::AC, Verdict::RE, Verdict::WA]);
    assert!(s.cases[1].message.as_deref().is_some_and(|m| m.starts_with("the checker failed: exit code 5")));
}

#[test]
fn an_over_limit_checker_cannot_accept_a_submission() {
    let checker = "import os\nos.write(1, b'x' * (2 << 20))";
    let s = judged(json!({"kind": "custom", "language": "python3", "source": checker}), "444");
    assert_eq!(s.cases.len(), 3);
    assert!(s.cases.iter().all(|c| c.verdict == Verdict::RE
        && c.message.as_deref() == Some("the checker failed: it ran past its limits")));
}

#[test]
fn a_checker_that_does_not_compile_judges_nothing() {
    let s = judged(json!({"kind": "custom", "language": "cpp20", "source": "int main( {"}), "444");
    assert!(s.broken && s.verdict.is_none() && s.cases.is_empty());
    assert!(s.message.is_some_and(|m| m.starts_with("the checker does not compile")));
}

#[test]
fn a_solution_cannot_read_its_checker() {
    // the checker sits beside the solution's directory, out of its reach
    let peek = "import os\nprint(4 if not os.path.exists(os.getcwd() + '.checker/main.py') else 0)";
    let sub: Submit = serde_json::from_value(json!({
        "language": "python3", "source": peek, "timeMs": 1000, "memoryMb": 256,
        "checker": {"kind": "custom", "language": "python3", "source": EVEN},
        "tests": [{"input": "", "answer": "4"}],
    }))
    .unwrap();
    let id = new_id();
    let mut s = Solution::new(id.clone(), sub.language, 1);
    evaluate(&env(), &id, &sub, &mut |ev: Event| s.apply(ev));
    s.finish();
    assert_eq!(s.verdict, Some(Verdict::AC), "{s:?}");
}
