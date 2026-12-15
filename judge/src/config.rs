//! What the judge is told by its environment.

use std::path::PathBuf;
use std::str::FromStr;

pub struct Config {
    pub port: u16,
    /// solutions judged at once, one per worker thread
    pub workers: usize,
    /// solutions that may wait; past this a new one is refused
    pub queue: usize,
    /// finished solutions kept for polling
    pub keep: usize,
    /// where each solution gets its scratch directory
    pub work: PathBuf,
    /// the cgroup v2 filesystem the judge owns (its own namespace's root)
    pub cgroup: PathBuf,
    /// the first worker's uid; worker `i` runs solutions as `runner_uid + i`
    pub runner_uid: u32,
}

fn var<T: FromStr>(name: &str, default: T) -> T {
    match std::env::var(name) {
        Ok(v) => v
            .parse()
            .unwrap_or_else(|_| panic!("{name}={v} is not a valid value")),
        Err(_) => default,
    }
}

impl Config {
    pub fn from_env() -> Config {
        Config {
            port: var("JUDGE_PORT", 8080),
            workers: var("JUDGE_WORKERS", 2usize).max(1),
            queue: var("JUDGE_QUEUE", 500),
            keep: var("JUDGE_KEEP", 5000),
            work: var("JUDGE_WORK", PathBuf::from("/judge/work")),
            cgroup: var("JUDGE_CGROUP", PathBuf::from("/sys/fs/cgroup")),
            runner_uid: var("JUDGE_RUNNER_UID", 10002),
        }
    }
}
