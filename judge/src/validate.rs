//! What the judge refuses before anything is queued (PRD L1).

use std::collections::HashSet;

use crate::model::Submit;

pub const MAX_SOURCE: usize = 64 * 1024;
pub const MAX_TEST_BYTES: usize = 64 * 1024 * 1024;
pub const MAX_TESTS: usize = 100;

pub fn validate(s: &Submit) -> Result<(), String> {
    if s.source.len() > MAX_SOURCE {
        return Err("source: at most 64 KB".into());
    }
    if !(100..=10_000).contains(&s.time_ms) {
        return Err("timeMs: between 100 and 10000".into());
    }
    if !(16..=1024).contains(&s.memory_mb) {
        return Err("memoryMb: between 16 and 1024".into());
    }
    if s.tests.is_empty() || s.tests.len() > MAX_TESTS {
        return Err("tests: between 1 and 100".into());
    }
    let bytes: usize = s.tests.iter().map(|t| t.input.len() + t.answer.len()).sum();
    if bytes > MAX_TEST_BYTES {
        return Err("tests: inputs and answers come to more than 64 MB".into());
    }
    let mut seen = HashSet::new();
    for id in s.test_ids() {
        if id.is_empty() {
            return Err("tests: an id cannot be empty".into());
        }
        if !seen.insert(id.clone()) {
            return Err(format!("tests: two tests are called {id}"));
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::lang::Lang;
    use crate::model::{CheckerSpec, TestCase};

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
        }
    }

    #[test]
    fn accepts_a_solution_within_every_bound() {
        let mut s = submit();
        s.source = "x".repeat(MAX_SOURCE);
        s.time_ms = 10_000;
        s.memory_mb = 16;
        assert_eq!(validate(&s), Ok(()));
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
    fn refuses_tests_over_64_mb_in_all() {
        let mut s = submit();
        let half = "1".repeat(MAX_TEST_BYTES / 2);
        s.tests = vec![test(None, &half), test(None, &half)];
        assert!(validate(&s).unwrap_err().contains("64 MB"));
    }

    #[test]
    fn refuses_two_tests_with_one_id_even_when_one_is_numbered() {
        let mut s = submit();
        // the second test, sent without an id, is numbered 2
        s.tests = vec![test(Some("2"), "1 2"), test(None, "1 2")];
        assert_eq!(validate(&s), Err("tests: two tests are called 2".into()));
    }
}
