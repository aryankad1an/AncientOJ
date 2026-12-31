//! The queue solutions and executions wait in, and what they come to, kept
//! for polling.

use std::collections::{HashMap, VecDeque};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Arc, Condvar, Mutex, MutexGuard};
use std::time::{SystemTime, UNIX_EPOCH};

use crate::model::{Execute, Execution, Status, Submit};

/// A lock whose holder panicked is still usable: every update is a whole value.
fn lock<T>(m: &Mutex<T>) -> MutexGuard<'_, T> {
    m.lock().unwrap_or_else(|e| e.into_inner())
}

pub struct Job {
    pub id: String,
    pub work: Work,
}

/// What a worker is asked to do: judge a solution, or run a program and keep
/// what it prints.
pub enum Work {
    Submit(Submit),
    Execute(Execute),
}

#[derive(Debug)]
pub struct Full;

/// First in, first out, and bounded (PRD Q2, Q4).
pub struct Queue {
    jobs: Mutex<VecDeque<Job>>,
    ready: Condvar,
    cap: usize,
}

impl Queue {
    pub fn new(cap: usize) -> Queue {
        Queue {
            jobs: Mutex::new(VecDeque::new()),
            ready: Condvar::new(),
            cap,
        }
    }

    pub fn push(&self, job: Job) -> Result<(), Full> {
        let mut jobs = lock(&self.jobs);
        if jobs.len() >= self.cap {
            return Err(Full);
        }
        jobs.push_back(job);
        drop(jobs);
        self.ready.notify_one();
        Ok(())
    }

    /// The oldest job, waiting for one if there is none.
    pub fn pop(&self) -> Job {
        let mut jobs = lock(&self.jobs);
        loop {
            if let Some(job) = jobs.pop_front() {
                return job;
            }
            jobs = self.ready.wait(jobs).unwrap_or_else(|e| e.into_inner());
        }
    }

    pub fn len(&self) -> usize {
        lock(&self.jobs).len()
    }

    pub fn is_empty(&self) -> bool {
        self.len() == 0
    }
}

struct Kept<T> {
    map: HashMap<String, T>,
    order: VecDeque<String>,
}

/// Active jobs are bounded by the queue and worker count. Only finished jobs age out.
pub struct Store<T> {
    kept: Mutex<Kept<T>>,
    keep: usize,
}

impl<T: Clone> Store<T> {
    pub fn new(keep: usize) -> Store<T> {
        Store {
            kept: Mutex::new(Kept {
                map: HashMap::new(),
                order: VecDeque::new(),
            }),
            keep: keep.max(1),
        }
    }

    pub fn insert(&self, id: &str, v: T) {
        lock(&self.kept).map.insert(id.to_string(), v);
    }

    /// Publish completion and apply retention together, so readers cannot take a partial result.
    pub fn finish(&self, id: &str, f: impl FnOnce(&mut T)) {
        let mut k = lock(&self.kept);
        let Some(job) = k.map.get_mut(id) else { return };
        f(job);
        k.order.push_back(id.to_string());
        while k.order.len() > self.keep {
            if let Some(old) = k.order.pop_front() {
                k.map.remove(&old);
            }
        }
    }

    pub fn remove(&self, id: &str) {
        let mut k = lock(&self.kept);
        k.map.remove(id);
        k.order.retain(|x| x != id);
    }

    pub fn get(&self, id: &str) -> Option<T> {
        lock(&self.kept).map.get(id).cloned()
    }

    /// Changes one in place; one that has been dropped is left alone.
    pub fn update(&self, id: &str, f: impl FnOnce(&mut T)) {
        if let Some(s) = lock(&self.kept).map.get_mut(id) {
            f(s);
        }
    }
}

impl Store<Execution> {
    /// Hands an execution over for good once it is done; until then, only its status.
    pub fn take(&self, id: &str) -> Option<Result<Execution, Status>> {
        let mut k = lock(&self.kept);
        match k.map.get(id)?.status {
            Status::Done => {
                k.order.retain(|x| x != id);
                k.map.remove(id).map(Ok)
            }
            other => Some(Err(other)),
        }
    }
}

#[derive(Default)]
struct Printed {
    map: HashMap<String, Vec<Arc<str>>>,
    order: VecDeque<String>,
    bytes: usize,
}

impl Printed {
    fn drop_one(&mut self, id: &str) {
        self.order.retain(|x| x != id);
        for text in self.map.remove(id).unwrap_or_default() {
            self.bytes -= text.len();
        }
    }
}

/// What solutions printed on each of their tests, in the order they ran, until
/// whoever asked for it has taken it. They can be large, so it is their size
/// that is bounded: past `room` the oldest go, never the one being added to.
pub struct Outputs {
    kept: Mutex<Printed>,
    room: usize,
}

impl Outputs {
    pub fn new(room: usize) -> Outputs {
        Outputs { kept: Mutex::default(), room }
    }

    pub fn open(&self, id: &str) {
        let mut k = lock(&self.kept);
        k.order.push_back(id.to_string());
        k.map.insert(id.to_string(), Vec::new());
    }

    pub fn push(&self, id: &str, text: Arc<str>) {
        let mut k = lock(&self.kept);
        let bytes = text.len();
        let Some(texts) = k.map.get_mut(id) else { return };
        texts.push(text);
        k.bytes += bytes;
        while k.bytes > self.room {
            let Some(old) = k.order.iter().find(|x| *x != id).cloned() else { break };
            k.drop_one(&old);
        }
    }

    /// What was printed on the `n`th test, from 1.
    pub fn get(&self, id: &str, n: usize) -> Option<Arc<str>> {
        lock(&self.kept).map.get(id)?.get(n.checked_sub(1)?).cloned()
    }

    pub fn remove(&self, id: &str) {
        lock(&self.kept).drop_one(id);
    }
}

static SEQ: AtomicU64 = AtomicU64::new(0);

/// Unique within one judge's life: the time, then a counter.
pub fn new_id() -> String {
    let ms = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis())
        .unwrap_or(0);
    format!("{ms:x}{:04x}", SEQ.fetch_add(1, Ordering::Relaxed) & 0xffff)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::lang::Lang;
    use crate::model::{CheckerSpec, Solution};

    fn job(id: &str) -> Job {
        Job {
            id: id.into(),
            work: Work::Submit(Submit {
                language: Lang::Python3,
                source: String::new(),
                time_ms: 1000,
                memory_mb: 64,
                checker: CheckerSpec::default(),
                tests: vec![],
                keep_output: 0,
                stop_at_failure: false,
            }),
        }
    }

    #[test]
    fn queue_hands_out_jobs_in_arrival_order() {
        let q = Queue::new(3);
        for id in ["a", "b", "c"] {
            q.push(job(id)).unwrap();
        }
        let order: Vec<String> = (0..3).map(|_| q.pop().id).collect();
        assert_eq!(order, ["a", "b", "c"]);
    }

    #[test]
    fn queue_refuses_a_job_past_its_capacity() {
        let q = Queue::new(2);
        q.push(job("a")).unwrap();
        q.push(job("b")).unwrap();
        assert!(q.push(job("c")).is_err());
        q.pop();
        assert!(q.push(job("c")).is_ok());
    }

    #[test]
    fn outputs_make_room_by_dropping_the_oldest_but_not_the_one_growing() {
        let o = Outputs::new(10);
        for id in ["a", "b"] {
            o.open(id);
            o.push(id, "12345".into());
        }
        o.push("a", "6".into());
        assert_eq!(o.get("a", 2).as_deref(), Some("6"));
        assert!(o.get("b", 1).is_none());
        o.push("a", "more than there is room for".into());
        assert!(o.get("a", 3).is_some() && o.get("a", 0).is_none());
        // once taken, its room is free again
        o.remove("a");
        o.open("c");
        o.open("d");
        o.push("c", "1234567890".into());
        assert!(o.get("c", 1).is_some() && o.get("a", 1).is_none());
    }

    #[test]
    fn an_execution_is_handed_over_once_and_only_when_it_is_done() {
        let s = Store::new(5);
        s.insert("a", Execution::new("a".into()));
        assert!(matches!(s.take("a"), Some(Err(Status::Queued))));
        s.finish("a", |e| e.status = Status::Done);
        assert!(matches!(s.take("a"), Some(Ok(_))));
        assert!(s.take("a").is_none());
    }

    #[test]
    fn store_forgets_the_oldest_past_keep() {
        let s = Store::new(2);
        for id in ["a", "b", "c"] {
            s.insert(id, Solution::new(id.into(), Lang::Cpp20, 1));
        }
        s.finish("b", |s| s.finish());
        s.finish("c", |s| s.finish());
        // Even a refused queue insertion cannot evict a result.
        s.insert("d", Solution::new("d".into(), Lang::Cpp20, 1));
        s.remove("d");
        assert!(s.get("a").is_some() && s.get("b").is_some());
        s.finish("a", |s| s.finish());
        assert!(s.get("b").is_none());
        assert!(s.get("a").is_some() && s.get("c").is_some());
    }
}
