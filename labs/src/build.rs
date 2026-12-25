//! A build turns a project's tests into files the judge can use: it prints the
//! scripted ones, checks every test has a file, answers them with the reference solution, then judges that solution the
//! way a contestant's would be. Each step writes its results as it ends.

use std::collections::HashMap;

use serde_json::{Value, json};
use sha2::{Digest, Sha256};
use tokio::sync::Semaphore;

use crate::judge::{Execution, Failed, Judge, Room, RunInput, RunOutput, TestCase};
use crate::model::{Doc, Test};
use crate::programs::{self, wrap};
use crate::store::{self, BuildRow, Db};
use crate::vocab::is_starter;

/// The most a project's tests may come to, inputs and answers together.
pub const MAX_BYTES: usize = 64 * 1024 * 1024;
/// The most one test's file may be, whether a script prints it or the solution.
const FILE_MB: usize = 16;
/// What a test script may use; its ten seconds are by the clock too, so one that
/// only waits is stopped as soon.
const SCRIPT: Room = Room { time_ms: 10_000, wall_ms: Some(10_000), memory_mb: 512, output_mb: FILE_MB };
/// Builds that run at once; each holds its tests' files in memory, so the rest wait.
static BUILDING: Semaphore = Semaphore::const_new(4);

/// What decides a test's build: if any of it changes, the build is stale.
pub fn fingerprint(doc: &Doc, t: &Test) -> String {
    // the notes are prose for the statement: they change no file and no verdict
    let c = &doc.checker;
    let mut what = json!({
        "validationVersion": 2,
        "test": {
            "origin": t.origin, "input": t.input, "answer": t.answer,
            "expected": t.expected, "lang": t.lang, "code": t.code, "id": t.id,
        },
        "solution": doc.solution,
        "checker": {"mode": c.mode, "builtin": c.builtin, "eps": c.eps, "lang": c.lang, "code": c.code},
        "timeMs": doc.meta.time_ms,
        "memoryMb": doc.meta.memory_mb,
    });
    // added only where it is set, so builds made before it existed stay good
    if !c.reads.is_empty() {
        what["checker"]["reads"] = json!(c.reads);
    }
    if !t.seed.is_empty() {
        what["test"]["seed"] = json!(t.seed);
    }
    let digest = Sha256::digest(what.to_string().as_bytes());
    digest.iter().map(|b| format!("{b:02x}")).collect()
}

/// How the judge compares a contestant's output, for this project.
pub fn judged_by(doc: &Doc) -> Value {
    let c = &doc.checker;
    if c.mode == "custom" {
        return json!({
            "kind": "custom",
            "language": c.lang,
            "source": programs::wrap_checker(&c.reads, &c.lang, &c.code),
        });
    }
    // a checker no longer shipped compares token by token, as the default does
    match c.builtin.as_str() {
        "rcmp" => json!({"kind": "float", "eps": c.tolerance().unwrap_or(1e-6)}),
        _ => json!({"kind": "tokens"}),
    }
}

/// The comparison the problem page states: what `toChecker` says in the browser.
pub fn shown_checker(doc: &Doc) -> Value {
    let c = &doc.checker;
    if c.mode == "custom" {
        let note = c.note.trim();
        let note = if note.is_empty() { "a custom checker decides this" } else { note };
        return json!({"kind": "special", "note": note});
    }
    match c.builtin.as_str() {
        "rcmp" => json!({"kind": "float", "eps": c.eps.trim()}),
        _ => json!({"kind": "tokens"}),
    }
}

pub fn clip(s: &str, max: usize) -> String {
    if s.len() <= max {
        return s.to_string();
    }
    let mut end = max;
    while !s.is_char_boundary(end) {
        end -= 1;
    }
    s[..end].to_string()
}

/// Why a build stopped short.
struct Stop(String);

impl From<sqlx::Error> for Stop {
    fn from(e: sqlx::Error) -> Stop {
        Stop(format!("the build could not be saved: {e}"))
    }
}

impl From<Failed> for Stop {
    fn from(f: Failed) -> Stop {
        Stop(f.0)
    }
}

/// Runs a build to the end, in the background, and marks how it ended.
pub fn spawn(db: Db, judge: Judge, project: String, doc: Doc, only: Vec<String>) {
    tokio::spawn(async move {
        let _turn = BUILDING.acquire().await;
        let work = {
            let (db, project) = (db.clone(), project.clone());
            tokio::spawn(async move { run(&db, &judge, &project, &doc, &only).await })
        };
        // even one that panics is marked as ended, or the project could never be built again
        let failed = match work.await {
            Ok(ended) => ended.err().map(|Stop(m)| m.replace('\0', "")),
            Err(e) => {
                eprintln!("labs: the build of {project} broke off: {e}");
                Some("the build broke off; run the tests again".into())
            }
        };
        if let Err(e) = store::finish_run(&db, &project, failed.as_deref()).await {
            eprintln!("labs: could not finish the build of {project}: {e}");
        }
    });
}

async fn save_all(db: &Db, rows: &[BuildRow]) -> Result<(), Stop> {
    for r in rows {
        store::save_build(db, r).await?;
    }
    Ok(())
}

async fn run(db: &Db, judge: &Judge, project: &str, doc: &Doc, only: &[String]) -> Result<(), Stop> {
    let ids: Vec<String> = doc.tests.iter().map(|t| t.id.clone()).collect();
    store::prune_builds(db, project, &ids).await?;
    let tests: Vec<&Test> = doc
        .tests
        .iter()
        .filter(|t| only.is_empty() || only.contains(&t.id))
        .collect();
    let mut rows: Vec<BuildRow> = tests
        .iter()
        .map(|t| BuildRow {
            project_id: project.to_string(),
            test_id: t.id.clone(),
            fingerprint: fingerprint(doc, t),
            input: if t.scripted() { String::new() } else { t.input.clone() },
            ..BuildRow::default()
        })
        .collect();

    // A failed generation must not leave old ACs available for publishing.
    save_all(db, &rows).await?;
    generate(db, judge, project, &tests, &mut rows).await?;
    save_all(db, &rows).await?;
    let total: usize = rows.iter().map(|r| r.input.len()).sum();
    if total > MAX_BYTES {
        return Err(Stop("the tests come to more than 64 MB".into()));
    }

    check(&tests, &mut rows);
    save_all(db, &rows).await?;

    if is_starter("solution", &doc.solution.code) {
        for r in rows.iter_mut().filter(|r| r.valid == Some(true)) {
            r.message = Some("no reference solution yet".into());
        }
        save_all(db, &rows).await?;
        return Ok(());
    }
    answer(db, judge, project, doc, &tests, &mut rows).await?;
    save_all(db, &rows).await?;
    let total: usize = rows
        .iter()
        .map(|r| r.input.len() + r.answer.as_ref().map_or(0, String::len))
        .sum();
    if total > MAX_BYTES {
        return Err(Stop("the tests come to more than 64 MB".into()));
    }

    grade(db, judge, project, doc, &mut rows).await?;
    save_all(db, &rows).await
}

/// What a program printed for a test, or why there is no file of it, in words
/// that go after the program's name.
fn printed<'a>(o: &'a RunOutput, ex: &Execution, room: &Room) -> Result<&'a str, String> {
    if o.clean() {
        // text in the database holds every character but this one
        return if o.stdout.contains('\0') {
            Err("printed a zero byte (\\0), which a test cannot hold".into())
        } else {
            Ok(&o.stdout)
        };
    }
    let kept: usize = ex.runs.iter().map(|r| r.stdout.len()).sum();
    if o.outcome == "ole" && kept + (room.output_mb << 20) > MAX_BYTES {
        return Err("printed more than there is room for: the tests may come to 64 MB".into());
    }
    Err(o.ending(room))
}

fn invalid(r: &mut BuildRow, fault: String) {
    r.valid = Some(false);
    r.fault = Some(fault);
}

/// Step 1: every script prints its file. Scripts that read the same are one
/// program, run once per test with each test's seed.
async fn generate(db: &Db, judge: &Judge, project: &str, tests: &[&Test], rows: &mut [BuildRow]) -> Result<(), Stop> {
    store::step(db, project, "generate", 0).await?;
    let mut groups: Vec<((String, String), Vec<usize>)> = Vec::new();
    for (i, t) in tests.iter().enumerate() {
        if !t.scripted() {
            continue;
        }
        if t.code.trim().is_empty() {
            invalid(&mut rows[i], "the test has no script".into());
            continue;
        }
        let key = (t.lang.clone(), t.code.clone());
        match groups.iter_mut().find(|(k, _)| *k == key) {
            Some((_, at)) => at.push(i),
            None => groups.push((key, vec![i])),
        }
    }
    let mut done = tests.iter().filter(|t| !t.scripted() || t.code.trim().is_empty()).count();
    store::step(db, project, "generate", done as i32).await?;
    for ((lang, code), at) in groups {
        let runs = at
            .iter()
            .map(|&i| RunInput {
                id: tests[i].id.clone(),
                input: format!("{}\n", tests[i].seeded()),
            })
            .collect();
        let source = wrap("generator", &lang, &code, &[]);
        let ex = judge.execute(&lang, &source, &SCRIPT, runs).await?;
        for &i in &at {
            let r = &mut rows[i];
            if let Some(why) = &ex.compile {
                invalid(r, format!("the test script does not compile: {}", clip(why, 2000)));
                continue;
            }
            match ex.runs.iter().find(|o| o.id == r.test_id) {
                Some(o) => match printed(o, &ex, &SCRIPT) {
                    Ok(text) => r.input = text.to_string(),
                    Err(why) => invalid(r, format!("the test script {why}")),
                },
                None => invalid(r, "the judge did not run the test script".into()),
            }
        }
        done += at.len();
        store::step(db, project, "generate", done as i32).await?;
    }
    Ok(())
}

/// Step 2: a test is one when it has a file. Reading the file against the
/// input format is off for now, with the Input validation section.
fn check(tests: &[&Test], rows: &mut [BuildRow]) {
    for (t, r) in tests.iter().zip(rows).filter(|(_, r)| r.valid != Some(false)) {
        if r.input.trim().is_empty() {
            let why = if t.scripted() { "the test script printed nothing" } else { "the test has no input" };
            invalid(r, why.into());
        } else {
            r.valid = Some(true);
        }
    }
}

/// Step 3: the reference solution's output for every valid test. A test
/// with its own answer keeps it, and the output is kept beside it.
async fn answer(db: &Db, judge: &Judge, project: &str, doc: &Doc, tests: &[&Test], rows: &mut [BuildRow]) -> Result<(), Stop> {
    store::step(db, project, "answer", 0).await?;
    let valid: Vec<usize> = (0..rows.len()).filter(|&i| rows[i].valid == Some(true)).collect();
    if valid.is_empty() {
        return Ok(());
    }
    let runs = valid
        .iter()
        .map(|&i| RunInput {
            id: rows[i].test_id.clone(),
            input: rows[i].input.clone(),
        })
        .collect();
    let s = &doc.solution;
    let room = Room { time_ms: doc.meta.time_ms, wall_ms: None, memory_mb: doc.meta.memory_mb, output_mb: FILE_MB };
    let ex = judge.execute(&s.lang, &s.code, &room, runs).await?;
    if let Some(why) = &ex.compile {
        return Err(Stop(format!("the reference solution does not compile: {}", clip(why, 2000))));
    }
    for &i in &valid {
        let (t, r) = (tests[i], &mut rows[i]);
        let ran = ex.runs.iter().find(|o| o.id == r.test_id);
        if let Some(o) = ran {
            r.ms = o.ms as i32;
            r.memory_kb = o.memory_kb as i32;
        }
        if !t.from_solution() {
            r.answer = Some(t.expected.clone());
            r.output = ran.map(|o| o.stdout.replace('\0', ""));
            // told in place of the judge's shorter word for it, if the judge has it stop there too
            r.message = ran.and_then(|o| printed(o, &ex, &room).err()).map(|why| format!("the reference solution {why}"));
            continue;
        }
        match ran {
            Some(o) => match printed(o, &ex, &room) {
                Ok(text) => r.answer = Some(text.to_string()),
                Err(why) => r.message = Some(format!("the reference solution {why}")),
            },
            None => r.message = Some("the judge did not run the reference solution".into()),
        }
    }
    store::step(db, project, "answer", rows.len() as i32).await?;
    Ok(())
}

/// Step 4: the reference solution judged against every answered test, as a
/// contestant's would be.
async fn grade(db: &Db, judge: &Judge, project: &str, doc: &Doc, rows: &mut [BuildRow]) -> Result<(), Stop> {
    store::step(db, project, "judge", 0).await?;
    let tests: Vec<TestCase> = rows
        .iter()
        .filter_map(|r| {
            r.answer.as_ref().map(|a| TestCase {
                id: r.test_id.clone(),
                input: r.input.clone(),
                answer: a.clone(),
            })
        })
        .collect();
    if tests.is_empty() {
        return Ok(());
    }
    let s = &doc.solution;
    let got = judge
        .submit(&s.lang, &s.code, doc.meta.time_ms, doc.meta.memory_mb, &judged_by(doc), tests)
        .await?;
    if got.broken || got.verdict.as_deref() == Some("CE") {
        let why = got.message.map(|m| m.replace('\0', "")).unwrap_or_else(|| "the judge failed".into());
        return Err(Stop(why));
    }
    let by_id: HashMap<&str, _> = got.cases.iter().map(|c| (c.id.as_str(), c)).collect();
    for r in rows.iter_mut() {
        if let Some(c) = by_id.get(r.test_id.as_str()) {
            r.verdict = Some(c.verdict.clone());
            let judged = matches!(c.verdict.as_str(), "AC" | "WA") || r.message.is_none();
            if judged || c.message.as_deref().is_some_and(|m| m.starts_with("the checker")) {
                r.message = c.message.clone();
            }
            r.ms = c.ms as i32;
            r.memory_kb = c.memory_kb as i32;
        }
    }
    store::step(db, project, "judge", rows.len() as i32).await?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_test_goes_stale_when_what_builds_it_changes_and_not_a_note() {
        let mut d = Doc::blank();
        let before = fingerprint(&d, &d.tests[0]);
        d.tests[0].note = "explains the sample".into();
        d.tests[0].sample = false;
        d.checker.note = "any order is accepted".into();
        d.bounds[0].note = "bars in the histogram".into();
        // the ranges are the statement's while nothing reads a file against them
        d.bounds[0].hi = "10".into();
        assert_eq!(fingerprint(&d, &d.tests[0]), before);
        d.meta.time_ms += 1;
        assert_ne!(fingerprint(&d, &d.tests[0]), before);
    }

    #[test]
    fn what_a_program_printed_is_a_file_only_where_it_can_be_kept() {
        let ran = |outcome: &str, stdout: &str| RunOutput {
            id: "t".into(),
            outcome: outcome.into(),
            exit: Some(0),
            signal: None,
            ms: 1,
            memory_kb: 1,
            stdout: stdout.into(),
            stderr: String::new(),
        };
        let ex = |runs| Execution { status: "done".into(), compile: None, broken: None, runs };
        assert_eq!(printed(&ran("ok", "1 2\n"), &ex(vec![]), &SCRIPT), Ok("1 2\n"));
        assert!(printed(&ran("ok", "1\0"), &ex(vec![]), &SCRIPT).unwrap_err().contains("zero byte"));
        let over = ran("ole", "");
        assert_eq!(printed(&over, &ex(vec![]), &SCRIPT).unwrap_err(), "printed more than 16 MB");
        // the tests before it left less room than one file may take
        let full = ex(vec![ran("ok", &"7".repeat(49 << 20))]);
        assert!(printed(&over, &full, &SCRIPT).unwrap_err().contains("64 MB"));
    }

    #[test]
    fn a_script_is_handed_the_seed_it_was_given_or_the_test_s_own() {
        let mut d = Doc::blank();
        let own = d.tests[0].seeded();
        let before = fingerprint(&d, &d.tests[0]);
        d.tests[0].seed = "42".into();
        assert_eq!(d.tests[0].seeded(), 42);
        assert_ne!(fingerprint(&d, &d.tests[0]), before);
        d.tests[0].seed = "not a number".into();
        assert_eq!(d.tests[0].seeded(), own);
    }

    #[test]
    fn each_shipped_checker_is_judged_by_its_own_comparison() {
        let mut d = Doc::blank();
        let kind = |d: &Doc| judged_by(d)["kind"].as_str().unwrap().to_string();
        // one no longer shipped compares as the default does
        for (id, want) in [("wcmp", "tokens"), ("yesno", "tokens"), ("rcmp", "float")] {
            d.checker.builtin = id.into();
            assert_eq!(kind(&d), want, "{id}");
            assert_eq!(shown_checker(&d)["kind"], want);
        }
        d.checker.eps = " 1e-4 ".into();
        assert_eq!(judged_by(&d)["eps"], 1e-4);
        assert_eq!(shown_checker(&d)["eps"], "1e-4");
        d.checker.mode = "custom".into();
        assert_eq!(kind(&d), "custom");
    }

    #[test]
    fn a_checker_is_handed_what_it_says_it_reads() {
        let mut d = Doc::blank();
        d.checker.mode = "custom".into();
        let source = |d: &Doc| judged_by(d)["source"].as_str().unwrap().to_string();
        assert!(source(&d).contains("return check(inp) ?"));
        let output = fingerprint(&d, &d.tests[0]);
        d.checker.reads = "answer".into();
        assert!(source(&d).contains("return check(inp, ans) ?"));
        assert_ne!(fingerprint(&d, &d.tests[0]), output);
        // one written before there was a choice is still handed the files as lines
        d.checker.reads.clear();
        assert!(source(&d).contains("aoj_file(\"output.txt\")"));
    }
}
