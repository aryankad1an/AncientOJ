//! The judge, as Labs uses it: `execute` runs one program over several inputs
//! and keeps what it prints; `submit` judges the reference solution the way a
//! contestant's would be. Both post, then poll until the judge is done.

use std::time::{Duration, Instant};

use serde::{Deserialize, Serialize};
use serde_json::Value;

pub const JUDGE_DOWN: &str = "the judge is not running; try again shortly";

#[derive(Clone)]
pub struct Judge {
    url: String,
    http: reqwest::Client,
}

#[derive(Clone, Debug, Serialize)]
pub struct RunInput {
    pub id: String,
    pub input: String,
}

#[derive(Clone, Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RunOutput {
    pub id: String,
    /// `ok`, `tle`, `mle`, `re` or `ole`
    pub outcome: String,
    pub exit: Option<i32>,
    pub ms: u64,
    pub memory_kb: u64,
    pub stdout: String,
    pub stderr: String,
}

impl RunOutput {
    /// Exited 0 within its limits.
    pub fn clean(&self) -> bool {
        self.outcome == "ok" && self.exit == Some(0)
    }

    /// How a run that was not clean ended, in a line a setter reads.
    pub fn ending(&self) -> String {
        let said = self.stderr.trim();
        let said = if said.is_empty() {
            String::new()
        } else {
            let tail: String = said.chars().take(300).collect();
            format!(": {tail}")
        };
        match self.outcome.as_str() {
            "tle" => format!("ran past the time limit ({} ms)", self.ms),
            "mle" => format!("ran past the memory limit ({} kB)", self.memory_kb),
            "ole" => "printed more than the build may keep".to_string(),
            _ => match self.exit {
                Some(code) => format!("exited with code {code}{said}"),
                None => format!("was killed{said}"),
            },
        }
    }
}

#[derive(Clone, Debug, Deserialize)]
pub struct Execution {
    pub status: String,
    pub compile: Option<String>,
    /// the judge itself failed
    #[serde(default)]
    pub broken: Option<String>,
    #[serde(default)]
    pub runs: Vec<RunOutput>,
}

#[derive(Clone, Debug, Serialize)]
pub struct TestCase {
    pub id: String,
    pub input: String,
    pub answer: String,
}

#[derive(Clone, Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CaseResult {
    pub id: String,
    pub verdict: String,
    pub ms: u64,
    pub memory_kb: u64,
    pub message: Option<String>,
}

#[derive(Clone, Debug, Deserialize)]
pub struct Solution {
    pub verdict: Option<String>,
    pub status: String,
    #[serde(default)]
    pub broken: bool,
    pub message: Option<String>,
    #[serde(default)]
    pub cases: Vec<CaseResult>,
}

#[derive(Deserialize)]
struct Accepted {
    id: String,
}

/// Why a call to the judge did not come back with a result.
#[derive(Debug)]
pub struct Failed(pub String);

const POLL: Duration = Duration::from_millis(150);
const PATIENCE: Duration = Duration::from_secs(600);

impl Judge {
    pub fn new(url: &str) -> Judge {
        Judge {
            url: url.trim_end_matches('/').to_string(),
            http: reqwest::Client::builder()
                .timeout(Duration::from_secs(120))
                .build()
                .expect("an HTTP client"),
        }
    }

    async fn post(&self, path: &str, body: &Value) -> Result<String, Failed> {
        let res = self
            .http
            .post(format!("{}{path}", self.url))
            .json(body)
            .send()
            .await
            .map_err(|_| Failed(JUDGE_DOWN.into()))?;
        let status = res.status();
        let text = res.text().await.map_err(|_| Failed(JUDGE_DOWN.into()))?;
        if !status.is_success() {
            let detail = serde_json::from_str::<Value>(&text)
                .ok()
                .and_then(|v| v.get("detail").and_then(Value::as_str).map(String::from))
                .unwrap_or(text);
            return Err(Failed(format!("the judge refused the run: {detail}")));
        }
        serde_json::from_str::<Accepted>(&text)
            .map(|a| a.id)
            .map_err(|_| Failed("the judge answered in a shape Labs does not read".into()))
    }

    /// Ask for `path` until its status is `done`.
    async fn wait<T: for<'de> Deserialize<'de>>(&self, path: &str, done: impl Fn(&T) -> bool) -> Result<T, Failed> {
        let start = Instant::now();
        loop {
            tokio::time::sleep(POLL).await;
            let res = self
                .http
                .get(format!("{}{path}", self.url))
                .send()
                .await
                .map_err(|_| Failed(JUDGE_DOWN.into()))?;
            if !res.status().is_success() {
                return Err(Failed(format!("the judge lost the run ({})", res.status())));
            }
            let got: T = res
                .json()
                .await
                .map_err(|_| Failed("the judge answered in a shape Labs does not read".into()))?;
            if done(&got) {
                return Ok(got);
            }
            if start.elapsed() > PATIENCE {
                return Err(Failed("the judge took more than ten minutes".into()));
            }
        }
    }

    pub async fn execute(&self, language: &str, source: &str, time_ms: i64, memory_mb: i64, runs: Vec<RunInput>) -> Result<Execution, Failed> {
        let body = serde_json::json!({
            "language": language,
            "source": source,
            "timeMs": time_ms,
            "memoryMb": memory_mb,
            "runs": runs,
        });
        let id = self.post("/executions", &body).await?;
        let done = self.wait(&format!("/executions/{id}"), |e: &Execution| e.status == "done").await?;
        match done.broken {
            Some(why) => Err(Failed(why)),
            None => Ok(done),
        }
    }

    pub async fn submit(&self, language: &str, source: &str, time_ms: i64, memory_mb: i64, checker: &Value, tests: Vec<TestCase>) -> Result<Solution, Failed> {
        let body = serde_json::json!({
            "language": language,
            "source": source,
            "timeMs": time_ms,
            "memoryMb": memory_mb,
            "checker": checker,
            "tests": tests,
        });
        let id = self.post("/submissions", &body).await?;
        self.wait(&format!("/submissions/{id}"), |s: &Solution| s.status == "done").await
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn run(outcome: &str, exit: Option<i32>, stderr: &str) -> RunOutput {
        RunOutput {
            id: "t".into(),
            outcome: outcome.into(),
            exit,
            ms: 1000,
            memory_kb: 2048,
            stdout: String::new(),
            stderr: stderr.into(),
        }
    }

    #[test]
    fn a_run_that_was_not_clean_says_how_it_ended() {
        assert!(run("ok", Some(0), "").clean());
        assert!(!run("ok", Some(1), "").clean());
        assert_eq!(run("tle", None, "").ending(), "ran past the time limit (1000 ms)");
        assert_eq!(run("re", Some(3), " boom \n").ending(), "exited with code 3: boom");
        assert_eq!(run("re", None, "").ending(), "was killed");
    }
}
