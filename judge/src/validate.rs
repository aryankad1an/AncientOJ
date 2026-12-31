//! What the judge refuses before anything is queued (PRD L1).

use std::collections::HashSet;

use crate::model::{CheckerKind, Execute, Submit};

pub const MAX_SOURCE: usize = 64 * 1024;
/// A setter's program comes wrapped in the harness that reads its input for it.
pub const MAX_PROGRAM: usize = 256 * 1024;
pub const MAX_TEST_BYTES: usize = 128 * 1024 * 1024;
pub const MAX_TESTS: usize = 100;
/// The most of one test's output that is kept to be read whole, and of all of a
/// submission's together.
pub const MAX_OUTPUT: usize = 16 << 20;
pub const MAX_OUTPUTS: usize = 128 << 20;

pub fn validate(s: &Submit) -> Result<(), String> {
    if s.source.len() > MAX_SOURCE {
        return Err("source: at most 64 KB".into());
    }
    limits(s.time_ms, s.memory_mb)?;
    if s.keep_output > MAX_OUTPUT {
        return Err("keepOutput: at most 16 MB".into());
    }
    if s.tests.is_empty() || s.tests.len() > MAX_TESTS {
        return Err("tests: between 1 and 100".into());
    }
    let bytes: usize = s.tests.iter().map(|t| t.input.len() + t.answer.len()).sum();
    if bytes > MAX_TEST_BYTES {
        return Err("tests: inputs and answers come to more than 128 MB".into());
    }
    unique(s.test_ids(), "tests")?;
    let c = &s.checker;
    match c.kind {
        CheckerKind::Float if !c.eps.is_some_and(|e| e.is_finite() && e > 0.0) => {
            Err("checker: a float checker needs an eps above 0".into())
        }
        CheckerKind::Custom => match (&c.language, &c.source) {
            (Some(_), Some(src)) if !src.trim().is_empty() && src.len() <= MAX_PROGRAM => Ok(()),
            (Some(_), Some(src)) if src.len() > MAX_PROGRAM => Err("checker: at most 256 KB".into()),
            _ => Err("checker: a custom checker needs its language and source".into()),
        },
        _ => Ok(()),
    }
}

/// What an execution has to be before it is queued.
pub fn validate_execute(e: &Execute) -> Result<(), String> {
    if e.source.len() > MAX_PROGRAM {
        return Err("source: at most 256 KB".into());
    }
    limits(e.time_ms, e.memory_mb)?;
    if !e.wall_ms.is_none_or(|w| (100..=30_000).contains(&w)) {
        return Err("wallMs: between 100 and 30000".into());
    }
    if !e.output_bytes.is_none_or(|b| (1..=MAX_TEST_BYTES as u64).contains(&b)) {
        return Err("outputBytes: at most 128 MB".into());
    }
    if e.runs.is_empty() || e.runs.len() > MAX_TESTS {
        return Err("runs: between 1 and 100".into());
    }
    if e.runs.iter().map(|r| r.input.len()).sum::<usize>() > MAX_TEST_BYTES {
        return Err("runs: inputs come to more than 128 MB".into());
    }
    unique(e.runs.iter().map(|r| r.id.clone()).collect(), "runs")
}

fn limits(time_ms: u64, memory_mb: u64) -> Result<(), String> {
    if !(100..=10_000).contains(&time_ms) {
        return Err("timeMs: between 100 and 10000".into());
    }
    if !(16..=1024).contains(&memory_mb) {
        return Err("memoryMb: between 16 and 1024".into());
    }
    Ok(())
}

fn unique(ids: Vec<String>, what: &str) -> Result<(), String> {
    let mut seen = HashSet::new();
    for id in ids {
        if id.is_empty() {
            return Err(format!("{what}: an id cannot be empty"));
        }
        if !seen.insert(id.clone()) {
            return Err(format!("{what}: two are called {id}"));
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::lang::Lang;
    use crate::model::{CheckerSpec, RunInput, TestCase};

    fn test(id: Option<&str>, input: &str) -> TestCase {
        TestCase {
            id: id.map(Into::into),
            input: input.into(),
            answer: "3".into(),
        }
    }

    fn submit() -> Submit {
        Submit {
            language: Lang::Cpp20,
            source: "int main() {}".into(),
            time_ms: 1000,
            memory_mb: 256,
            checker: CheckerSpec::default(),
            tests: vec![test(None, "1 2")],
            keep_output: 0,
            stop_at_failure: false,
        }
    }

    #[test]
    fn accepts_a_solution_within_every_bound() {
        let mut s = submit();
        s.source = "x".repeat(MAX_SOURCE);
        s.time_ms = 10_000;
        s.memory_mb = 16;
        s.keep_output = MAX_OUTPUT;
        assert_eq!(validate(&s), Ok(()));
        s.keep_output += 1;
        assert!(validate(&s).is_err());
    }

    #[test]
    fn refuses_a_source_over_64_kb() {
        let mut s = submit();
        s.source = "x".repeat(MAX_SOURCE + 1);
        assert!(validate(&s).unwrap_err().starts_with("source"));
    }

    #[test]
    fn refuses_limits_outside_their_ranges() {
        for (t, m) in [(99, 256), (10_001, 256), (1000, 15), (1000, 1025)] {
            let mut s = submit();
            s.time_ms = t;
            s.memory_mb = m;
            assert!(validate(&s).is_err(), "timeMs {t} memoryMb {m}");
        }
    }

    #[test]
    fn refuses_no_tests_and_more_than_100() {
        let mut s = submit();
        s.tests.clear();
        assert!(validate(&s).is_err());
        s.tests = (0..=MAX_TESTS).map(|_| test(None, "1 2")).collect();
        assert!(validate(&s).is_err());
    }

    #[test]
    fn refuses_tests_over_128_mb_in_all() {
        let mut s = submit();
        let half = "1".repeat(MAX_TEST_BYTES / 2);
        s.tests = vec![test(None, &half), test(None, &half)];
        assert!(validate(&s).unwrap_err().contains("128 MB"));
    }

    #[test]
    fn refuses_two_tests_with_one_id_even_when_one_is_numbered() {
        let mut s = submit();
        // the second test, sent without an id, is numbered 2
        s.tests = vec![test(Some("2"), "1 2"), test(None, "1 2")];
        assert_eq!(validate(&s), Err("tests: two are called 2".into()));
    }

    #[test]
    fn a_custom_checker_needs_its_program_and_a_float_one_its_eps() {
        let mut s = submit();
        s.checker = CheckerSpec { kind: CheckerKind::Custom, ..CheckerSpec::default() };
        assert!(validate(&s).unwrap_err().contains("language and source"));
        s.checker.language = Some(Lang::Python3);
        s.checker.source = Some("x".repeat(MAX_PROGRAM + 1));
        assert!(validate(&s).unwrap_err().contains("256 KB"));
        s.checker.source = Some("print()".into());
        assert_eq!(validate(&s), Ok(()));
        s.checker = CheckerSpec { kind: CheckerKind::Float, eps: Some(0.0), ..CheckerSpec::default() };
        assert!(validate(&s).unwrap_err().contains("eps"));
    }

    #[test]
    fn an_execution_takes_a_harnessed_program_and_named_runs() {
        let run = |id: &str| RunInput { id: id.into(), input: "1".into() };
        let mut e = Execute {
            language: Lang::Python3,
            source: "x".repeat(MAX_PROGRAM),
            time_ms: 10_000,
            memory_mb: 1024,
            wall_ms: None,
            output_bytes: Some(128 << 20),
            runs: vec![run("a"), run("b")],
        };
        assert_eq!(validate_execute(&e), Ok(()));
        e.output_bytes = Some((128 << 20) + 1);
        assert!(validate_execute(&e).unwrap_err().contains("outputBytes"));
        e.output_bytes = None;
        e.wall_ms = Some(30_001);
        assert!(validate_execute(&e).unwrap_err().contains("wallMs"));
        e.wall_ms = None;
        e.runs.push(run("a"));
        assert_eq!(validate_execute(&e), Err("runs: two are called a".into()));
        e.runs.clear();
        assert!(validate_execute(&e).is_err());
    }
}
