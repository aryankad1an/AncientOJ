//! What is sent to the judge and what it answers, in the site's own shapes
//! (`frontend/lib/judge.ts`).

use serde::{Deserialize, Serialize};

use crate::lang::Lang;

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub enum Verdict {
    AC,
    WA,
    TLE,
    MLE,
    RE,
    CE,
}

/// Worst first: the overall verdict is the first of these any test got.
const SEVERITY: [Verdict; 6] = [
    Verdict::CE,
    Verdict::RE,
    Verdict::MLE,
    Verdict::TLE,
    Verdict::WA,
    Verdict::AC,
];

pub fn worst(vs: &[Verdict]) -> Verdict {
    SEVERITY
        .into_iter()
        .find(|v| vs.contains(v))
        .unwrap_or(Verdict::AC)
}

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum CheckerKind {
    Exact,
    #[default]
    Tokens,
}

#[derive(Clone, Debug, Default, Deserialize)]
pub struct CheckerSpec {
    pub kind: CheckerKind,
}

#[derive(Clone, Debug, Deserialize)]
pub struct TestCase {
    #[serde(default)]
    pub id: Option<String>,
    pub input: String,
    pub answer: String,
}

#[derive(Clone, Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Submit {
    pub language: Lang,
    pub source: String,
    pub time_ms: u64,
    pub memory_mb: u64,
    #[serde(default)]
    pub checker: CheckerSpec,
    pub tests: Vec<TestCase>,
}

impl Submit {
    /// A test's id, or its 1-based position when it was sent without one.
    pub fn test_ids(&self) -> Vec<String> {
        self.tests
            .iter()
            .enumerate()
            .map(|(i, t)| t.id.clone().unwrap_or_else(|| (i + 1).to_string()))
            .collect()
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Status {
    Queued,
    Running,
    Done,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CaseResult {
    pub id: String,
    pub verdict: Verdict,
    pub ms: u64,
    pub memory_kb: u64,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub message: Option<String>,
    /// the start of what the program printed
    #[serde(skip_serializing_if = "Option::is_none")]
    pub output: Option<String>,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Solution {
    pub id: String,
    pub status: Status,
    pub language: Lang,
    /// how many tests there are, so a client can show progress
    pub tests: usize,
    pub verdict: Option<Verdict>,
    pub message: Option<String>,
    /// 1-based position of the first test that was not accepted
    pub failed_on: Option<usize>,
    pub ms: u64,
    pub memory_kb: u64,
    pub cases: Vec<CaseResult>,
}

/// What a worker reports while it judges a solution.
#[derive(Debug)]
pub enum Event {
    Running,
    CompileError(String),
    Case(CaseResult),
    /// the judge itself failed; the solution is not to blame
    Broken(String),
}

impl Solution {
    pub fn new(id: String, language: Lang, tests: usize) -> Solution {
        Solution {
            id,
            status: Status::Queued,
            language,
            tests,
            verdict: None,
            message: None,
            failed_on: None,
            ms: 0,
            memory_kb: 0,
            cases: Vec::new(),
        }
    }

    pub fn apply(&mut self, ev: Event) {
        match ev {
            Event::Running => self.status = Status::Running,
            Event::CompileError(m) => {
                self.verdict = Some(Verdict::CE);
                self.message = Some(m);
            }
            Event::Case(c) => self.cases.push(c),
            Event::Broken(m) => {
                self.verdict = Some(Verdict::RE);
                self.message = Some(m);
            }
        }
    }

    /// Done: the verdict is the worst test's, unless one was already given.
    pub fn finish(&mut self) {
        let vs: Vec<Verdict> = self.cases.iter().map(|c| c.verdict).collect();
        if self.verdict.is_none() {
            self.verdict = Some(worst(&vs));
        }
        self.failed_on = vs.iter().position(|v| *v != Verdict::AC).map(|i| i + 1);
        self.ms = self.cases.iter().map(|c| c.ms).max().unwrap_or(0);
        self.memory_kb = self.cases.iter().map(|c| c.memory_kb).max().unwrap_or(0);
        self.status = Status::Done;
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn case(verdict: Verdict, ms: u64, memory_kb: u64) -> CaseResult {
        CaseResult {
            id: "t".into(),
            verdict,
            ms,
            memory_kb,
            message: None,
            output: None,
        }
    }

    #[test]
    fn worst_follows_the_severity_order() {
        use Verdict::*;
        assert_eq!(worst(&[AC, WA, TLE]), TLE);
        assert_eq!(worst(&[WA, TLE, MLE]), MLE);
        assert_eq!(worst(&[MLE, RE, AC]), RE);
        assert_eq!(worst(&[AC, WA]), WA);
        assert_eq!(worst(&[]), AC);
    }

    #[test]
    fn finish_reports_first_failure_and_largest_time_and_memory() {
        let mut s = Solution::new("x".into(), Lang::Cpp20, 3);
        s.apply(Event::Case(case(Verdict::AC, 40, 900)));
        s.apply(Event::Case(case(Verdict::WA, 10, 3000)));
        s.apply(Event::Case(case(Verdict::TLE, 1000, 500)));
        s.finish();
        assert_eq!(s.verdict, Some(Verdict::TLE));
        assert_eq!(s.failed_on, Some(2));
        assert_eq!((s.ms, s.memory_kb), (1000, 3000));
        assert_eq!(s.status, Status::Done);
    }

    #[test]
    fn finish_keeps_a_compile_error() {
        let mut s = Solution::new("x".into(), Lang::Cpp20, 3);
        s.apply(Event::CompileError("main.cpp:1: error".into()));
        s.finish();
        assert_eq!(s.verdict, Some(Verdict::CE));
        assert_eq!(s.failed_on, None);
    }
}
