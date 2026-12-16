//! A build turns a project's tests into files the judge can use: it prints the
//! scripted ones, checks every file against the format and the validator,
//! answers them with the reference solution, then judges that solution the
//! way a contestant's would be. Each step writes its results as it ends.

use std::collections::HashMap;

use serde_json::{Value, json};
use sha2::{Digest, Sha256};

use crate::judge::{Failed, Judge, RunInput, TestCase};
use crate::model::{Doc, Test};
use crate::programs::{self, wrap};
use crate::rules::validate::{Validation, validate};
use crate::store::{self, BuildRow, Db};
use crate::vocab::{self, is_starter};

/// The most a project's tests may come to, inputs and answers together.
pub const MAX_BYTES: usize = 64 * 1024 * 1024;
/// What a build keeps of the solution's output for the setter to read.
const KEEP_OUTPUT: usize = 64 * 1024;
/// Limits for the setter's helper programs: generous, since they are not judged.
const HELPER_MS: i64 = 10_000;
const HELPER_MB: i64 = 1024;

/// What decides a test's build: if any of it changes, the build is stale.
pub fn fingerprint(doc: &Doc, t: &Test) -> String {
    // the notes are prose for the statement: they change no file and no verdict
    let c = &doc.checker;
    let bounds: Vec<Value> = doc
        .bounds
        .iter()
        .map(|b| json!({"name": b.name, "lo": b.lo, "hi": b.hi}))
        .collect();
    let what = json!({
        "test": {
            "origin": t.origin, "input": t.input, "answer": t.answer,
            "expected": t.expected, "lang": t.lang, "code": t.code, "id": t.id,
        },
        "format": doc.format,
        "bounds": bounds,
        "sums": doc.sums,
        "validator": doc.validator,
        "solution": doc.solution,
        "checker": {"mode": c.mode, "builtin": c.builtin, "eps": c.eps, "lang": c.lang, "code": c.code},
        "timeMs": doc.meta.time_ms,
        "memoryMb": doc.meta.memory_mb,
    });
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
            "source": wrap("checker", &c.lang, &c.code, &doc.format),
        });
    }
    match c.builtin.as_str() {
        "ncmp" => json!({"kind": "ints"}),
        "yesno" => json!({"kind": "yesno"}),
        "fcmp" => json!({"kind": "exact"}),
        id => match vocab::builtin(id) {
            Some(b) if b.compare == "float" => {
                let eps = b.eps.as_deref().unwrap_or(&c.eps);
                json!({"kind": "float", "eps": eps.trim().parse::<f64>().unwrap_or(1e-6)})
            }
            _ => json!({"kind": "tokens"}),
        },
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
    match vocab::builtin(&c.builtin) {
        Some(b) if b.compare == "float" => json!({"kind": "float", "eps": b.eps.clone().unwrap_or(c.eps.clone())}),
        Some(b) if b.compare == "exact" => json!({"kind": "exact"}),
        _ => json!({"kind": "tokens"}),
    }
}

fn clip(s: &str, max: usize) -> String {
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
        let ended = run(&db, &judge, &project, &doc, &only).await;
        let failed = ended.err().map(|Stop(m)| m);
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

    generate(db, judge, project, &tests, &mut rows).await?;
    save_all(db, &rows).await?;
    let total: usize = rows.iter().map(|r| r.input.len()).sum();
    if total > MAX_BYTES {
        return Err(Stop("the tests come to more than 64 MB".into()));
    }

    check(db, judge, project, doc, &mut rows).await?;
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
        let key = (t.lang.clone(), t.code.clone());
        match groups.iter_mut().find(|(k, _)| *k == key) {
            Some((_, at)) => at.push(i),
            None => groups.push((key, vec![i])),
        }
    }
    let mut done = tests.iter().filter(|t| !t.scripted()).count();
    store::step(db, project, "generate", done as i32).await?;
    for ((lang, code), at) in groups {
        if is_starter("generator", &code) {
            for &i in &at {
                invalid(&mut rows[i], "the test script is still the starter".into());
            }
            done += at.len();
            continue;
        }
        let runs = at
            .iter()
            .map(|&i| RunInput {
                id: tests[i].id.clone(),
                input: format!("{}\n", programs::seed(&tests[i].id)),
            })
            .collect();
        let source = wrap("generator", &lang, &code, &[]);
        let ex = judge.execute(&lang, &source, HELPER_MS, HELPER_MB, runs).await?;
        for &i in &at {
            let r = &mut rows[i];
            if let Some(why) = &ex.compile {
                invalid(r, format!("the test script does not compile: {}", clip(why, 2000)));
                continue;
            }
            match ex.runs.iter().find(|o| o.id == r.test_id) {
                Some(o) if o.clean() => r.input = o.stdout.clone(),
                Some(o) => invalid(r, format!("the test script {}", o.ending())),
                None => invalid(r, "the judge did not run the test script".into()),
            }
        }
        done += at.len();
        store::step(db, project, "generate", done as i32).await?;
    }
    Ok(())
}

/// Step 2: each file against the format, the ranges and the sums; then
/// against the setter's validator, when it is on.
async fn check(db: &Db, judge: &Judge, project: &str, doc: &Doc, rows: &mut [BuildRow]) -> Result<(), Stop> {
    store::step(db, project, "validate", 0).await?;
    let mut streams: Vec<(usize, String)> = Vec::new();
    let (params, _) = programs::params(&doc.format);
    for (i, r) in rows.iter_mut().enumerate() {
        if r.valid == Some(false) {
            continue;
        }
        if r.input.trim().is_empty() {
            invalid(r, "the test has no input".into());
            continue;
        }
        match validate(&r.input, &doc.format, &doc.bounds, &doc.sums) {
            Validation::Bad { line, text } => invalid(r, format!("line {line} · {text}")),
            Validation::Ok { parsed, .. } => {
                r.valid = Some(true);
                let stdin = if params.is_empty() {
                    r.input.clone()
                } else {
                    programs::stream(&parsed, &doc.format)
                };
                streams.push((i, stdin));
            }
        }
    }
    let v = &doc.validator;
    if v.on && !is_starter("validator", &v.code) && !streams.is_empty() {
        let runs = streams
            .iter()
            .map(|(i, stdin)| RunInput {
                id: rows[*i].test_id.clone(),
                input: stdin.clone(),
            })
            .collect();
        let source = wrap("validator", &v.lang, &v.code, &doc.format);
        let ex = judge.execute(&v.lang, &source, HELPER_MS, HELPER_MB, runs).await?;
        if let Some(why) = ex.compile {
            return Err(Stop(format!("the validator does not compile: {}", clip(&why, 2000))));
        }
        for (i, _) in &streams {
            let r = &mut rows[*i];
            match ex.runs.iter().find(|o| o.id == r.test_id) {
                Some(o) if o.clean() => {}
                Some(o) if o.outcome == "ok" && o.exit == Some(1) => {
                    invalid(r, "the validator rejects this test".into())
                }
                Some(o) => invalid(r, format!("the validator failed: it {}", o.ending())),
                None => invalid(r, "the judge did not run the validator".into()),
            }
        }
    }
    store::step(db, project, "validate", rows.len() as i32).await?;
    Ok(())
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
    let ex = judge
        .execute(&s.lang, &s.code, doc.meta.time_ms, doc.meta.memory_mb, runs)
        .await?;
    if let Some(why) = ex.compile {
        return Err(Stop(format!("the reference solution does not compile: {}", clip(&why, 2000))));
    }
    for &i in &valid {
        let (t, r) = (tests[i], &mut rows[i]);
        let ran = ex.runs.iter().find(|o| o.id == r.test_id);
        if let Some(o) = ran {
            r.output = Some(clip(&o.stdout, KEEP_OUTPUT));
            r.ms = o.ms as i32;
            r.memory_kb = o.memory_kb as i32;
        }
        if !t.from_solution() {
            r.answer = Some(t.expected.clone());
            continue;
        }
        match ran {
            Some(o) if o.clean() => r.answer = Some(o.stdout.clone()),
            Some(o) => r.message = Some(format!("the reference solution {}", o.ending())),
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
    if got.broken {
        let why = got.message.unwrap_or_else(|| "the judge failed".into());
        return Err(Stop(why));
    }
    let by_id: HashMap<&str, _> = got.cases.iter().map(|c| (c.id.as_str(), c)).collect();
    for r in rows.iter_mut() {
        if let Some(c) = by_id.get(r.test_id.as_str()) {
            r.verdict = Some(c.verdict.clone());
            r.message = c.message.clone();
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
        assert_eq!(fingerprint(&d, &d.tests[0]), before);
        d.bounds[0].hi = "10".into();
        assert_ne!(fingerprint(&d, &d.tests[0]), before);
        d.bounds[0].hi.clear();
        d.meta.time_ms += 1;
        assert_ne!(fingerprint(&d, &d.tests[0]), before);
    }

    #[test]
    fn each_shipped_checker_is_judged_by_its_own_comparison() {
        let mut d = Doc::blank();
        let kind = |d: &Doc| judged_by(d)["kind"].as_str().unwrap().to_string();
        for (id, want) in [("wcmp", "tokens"), ("ncmp", "ints"), ("yesno", "yesno"), ("fcmp", "exact"), ("rcmp6", "float")] {
            d.checker.builtin = id.into();
            assert_eq!(kind(&d), want, "{id}");
        }
        assert_eq!(judged_by(&d)["eps"], 1e-6);
        d.checker.mode = "custom".into();
        assert_eq!(kind(&d), "custom");
        assert!(judged_by(&d)["source"].as_str().unwrap().contains("aoj_file(\"output.txt\")"));
    }
}
