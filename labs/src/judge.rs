//! The judge, as Labs uses it: `execute` runs one program over several inputs
//! and keeps what it prints; `submit` judges the reference solution the way a
//! contestant's would be. Both post, then poll until the judge is done.

use std::borrow::Cow;
use std::time::{Duration, Instant};

use serde::{Deserialize, Serialize};
use serde_json::Value;
use tokio::sync::Semaphore;

pub const JUDGE_DOWN: &str = "the judge is not running; try again shortly";

#[derive(Clone)]
pub struct Judge {
    url: String,
    http: reqwest::Client,
}

/// One run of an execution. What it reads is lent, not copied: it can be megabytes.
#[derive(Debug, Serialize)]
pub struct RunInput<'a> {
    pub id: &'a str,
    pub input: Cow<'a, str>,
}

#[derive(Clone, Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RunOutput {
    pub id: String,
    /// `ok`, `tle`, `mle`, `re`, `ole` or `skipped`
    pub outcome: String,
    pub exit: Option<i32>,
    pub signal: Option<String>,
    pub ms: u64,
    pub memory_kb: u64,
    pub stdout: String,
    pub stderr: String,
}

/// What each run of an execution may use.
#[derive(Clone, Copy, Debug)]
pub struct Room {
    pub time_ms: i64,
    /// by the clock, where that is not the judge's to say
    pub wall_ms: Option<i64>,
    pub memory_mb: i64,
    pub output_mb: usize,
}

/// `10 s`, or `1500 ms` where it is no whole number of seconds.
fn span(ms: i64) -> String {
    if ms % 1000 == 0 { format!("{} s", ms / 1000) } else { format!("{ms} ms") }
}

impl RunOutput {
    /// Exited 0 within its limits.
    pub fn clean(&self) -> bool {
        self.outcome == "ok" && self.exit == Some(0)
    }

    /// How a run that was not clean ended, in a line a setter reads.
    /// The first line is enough by itself; what the program said is under it.
    pub fn ending(&self, room: &Room) -> String {
        let said = self.stderr.trim();
        // Python says what went wrong last, and the others first
        let line = if said.starts_with("Traceback") { said.lines().last() } else { said.lines().next() };
        let line: String = line.unwrap_or("").trim().chars().take(200).collect();
        let said = match said.lines().count() {
            0 => String::new(),
            1 => format!(": {line}"),
            _ => format!(": {line}\n{said}"),
        };
        match self.outcome.as_str() {
            "tle" => format!("ran past its time limit of {}", span(room.time_ms)),
            "mle" => format!("went over its memory limit of {} MB", room.memory_mb),
            "ole" => format!("printed more than {} MB", room.output_mb),
            "skipped" => "was not run, as it had already gone past its limits on other tests".to_string(),
            _ => match (self.exit, &self.signal) {
                (Some(code), _) => format!("exited with code {code}{said}"),
                (None, Some(signal)) => format!("crashed with {signal}{said}"),
                (None, None) => format!("was killed{said}"),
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

#[derive(Debug, Serialize)]
pub struct TestCase<'a> {
    pub id: &'a str,
    pub input: &'a str,
    pub answer: &'a str,
}

/// The program sent with either, and what each of its runs may use.
#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct Program<'a> {
    language: &'a str,
    source: &'a str,
    time_ms: i64,
    memory_mb: i64,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct Execute<'a> {
    #[serde(flatten)]
    program: Program<'a>,
    wall_ms: Option<i64>,
    output_bytes: usize,
    runs: &'a [RunInput<'a>],
}

#[derive(Serialize)]
struct Submit<'a> {
    #[serde(flatten)]
    program: Program<'a>,
    checker: &'a Value,
    tests: &'a [TestCase<'a>],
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

/// How long the judge is left before it is asked again: a moment at first, as most
/// programs are done in one, and longer each time.
const POLL: (Duration, Duration) = (Duration::from_millis(15), Duration::from_millis(200));
const PATIENCE: Duration = Duration::from_secs(600);

/// One program of Labs' at a time, whoever's it is: a long build then never has all of the
/// judge's workers, and what members run and submit goes on being judged.
static TURN: Semaphore = Semaphore::const_new(1);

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

    async fn post(&self, path: &str, body: &impl Serialize) -> Result<String, Failed> {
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
        let mut pause = POLL.0;
        loop {
            tokio::time::sleep(pause).await;
            pause = (pause * 3 / 2).min(POLL.1);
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

    pub async fn execute(&self, language: &str, source: &str, room: &Room, runs: &[RunInput<'_>]) -> Result<Execution, Failed> {
        let body = Execute {
            program: Program { language, source, time_ms: room.time_ms, memory_mb: room.memory_mb },
            wall_ms: room.wall_ms,
            output_bytes: room.output_mb << 20,
            runs,
        };
        let _turn = TURN.acquire().await;
        let id = self.post("/executions", &body).await?;
        let done = self.wait(&format!("/executions/{id}"), |e: &Execution| e.status == "done").await?;
        match done.broken {
            Some(why) => Err(Failed(why)),
            None => Ok(done),
        }
    }

    pub async fn submit(&self, language: &str, source: &str, time_ms: i64, memory_mb: i64, checker: &Value, tests: &[TestCase<'_>]) -> Result<Solution, Failed> {
        let body = Submit { program: Program { language, source, time_ms, memory_mb }, checker, tests };
        let _turn = TURN.acquire().await;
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
            signal: exit.is_none().then(|| "SIGSEGV".into()),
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
        let room = Room { time_ms: 10_000, wall_ms: None, memory_mb: 512, output_mb: 30 };
        let said = |r: RunOutput| r.ending(&room);
        assert_eq!(said(run("tle", None, "")), "ran past its time limit of 10 s");
        assert_eq!(run("tle", None, "").ending(&Room { time_ms: 1500, ..room }), "ran past its time limit of 1500 ms");
        assert_eq!(said(run("mle", None, "")), "went over its memory limit of 512 MB");
        assert_eq!(said(run("ole", None, "")), "printed more than 30 MB");
        assert_eq!(said(run("ok", Some(3), " boom \n")), "exited with code 3: boom");
        assert_eq!(said(run("re", None, "")), "crashed with SIGSEGV");
        // the line that says why comes first, whichever end the language puts it at
        let python = "Traceback (most recent call last):\n  File \"main.py\"\nValueError: no such size";
        assert_eq!(said(run("ok", Some(1), python)), format!("exited with code 1: ValueError: no such size\n{python}"));
        let cpp = "terminate called\n  what(): bad";
        assert_eq!(said(run("ok", Some(1), cpp)), format!("exited with code 1: terminate called\n{cpp}"));
    }
}
