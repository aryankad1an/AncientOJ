//! A build turns a project's tests into files the judge can use: it prints the
//! scripted ones, checks every test has a file that the setter's validator
//! passes, answers them with the reference solution, then judges that solution the way a contestant's would be. What the
//! last build made of these tests goes as it starts; what this one did is kept
//! once it ends, however far it got.

use std::borrow::Cow;
use std::collections::HashMap;
use std::time::Duration;

use serde_json::{Value, json};
use sha2::{Digest, Sha256};
use tokio::sync::Semaphore;

use crate::judge::{Execution, Failed, Judge, Room, RunInput, RunOutput, TestCase};
use crate::model::{Doc, Test};
use crate::programs::{self, wrap};
use crate::store::{self, BuildRow, Db};
use crate::vocab::is_starter;

/// The most a project's tests may come to, inputs and answers together.
pub const MAX_BYTES: usize = 128 * 1024 * 1024;
pub const TOO_MUCH: &str = "the tests come to more than 128 MB";
/// The most one test's file may be, whether a script prints it or the solution.
const FILE_MB: usize = 30;
/// What a test script may use; its ten seconds are by the clock too, so one that
/// only waits is stopped as soon.
const SCRIPT: Room = Room { time_ms: 10_000, wall_ms: Some(10_000), memory_mb: 512, output_mb: FILE_MB };
/// A validator has the same; what it prints is not kept.
const VALIDATOR: Room = Room { output_mb: 1, ..SCRIPT };
/// Builds that run at once; each holds its tests' files in memory, so the rest wait.
static BUILDING: Semaphore = Semaphore::const_new(4);

/// What decides a test's build: if any of it changes, the build is stale. After
/// the print of all of it come two of a part: what the validator's word hangs on,
/// and what the solution's verdict does, neither of which is the other's business.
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
    let verdict = digest(&what);
    let mut valid = json!({
        "origin": t.origin, "input": t.input, "lang": t.lang, "code": t.code, "seed": t.seed,
    });
    if doc.validator.runs() {
        let v = json!({"lang": doc.validator.lang, "code": doc.validator.code});
        valid["validator"] = v.clone();
        what["validator"] = v;
    }
    format!("{}.{}.{verdict}", digest(&what), digest(&valid))
}

fn digest(what: &Value) -> String {
    Sha256::digest(what.to_string().as_bytes()).iter().map(|b| format!("{b:02x}")).collect()
}

/// What of a build has changed since: anything, what the validator said, and the verdict.
#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct Stale {
    pub any: bool,
    pub valid: bool,
    pub verdict: bool,
}

/// A build beside its test as it is now, by their fingerprints. One from before
/// there were prints of the parts has that of the whole, which has to do.
pub fn stale(built: &str, now: Option<&str>) -> Stale {
    let now: Vec<&str> = now.unwrap_or_default().split('.').collect();
    let built: Vec<&str> = built.split('.').collect();
    if built[0] == now[0] {
        return Stale::default();
    }
    let changed = |part: usize| built.get(part).is_none_or(|b| now.get(part) != Some(b));
    Stale { any: true, valid: changed(1), verdict: changed(2) }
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
        return json!({"kind": "special"});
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
        // left running it could not be built again, so a database that is away is waited for
        for wait in [1, 5, 15, 60, 0] {
            let Err(e) = store::finish_run(&db, &project, failed.as_deref()).await else { break };
            eprintln!("labs: could not finish the build of {project}: {e}");
            tokio::time::sleep(Duration::from_secs(wait)).await;
        }
    });
}

async fn run(db: &Db, judge: &Judge, project: &str, doc: &Doc, only: &[String]) -> Result<(), Stop> {
    let all: Vec<&str> = doc.tests.iter().map(|t| t.id.as_str()).collect();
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

    // A build that breaks off must not leave old ACs available for publishing.
    let again: Vec<&str> = tests.iter().map(|t| t.id.as_str()).collect();
    store::drop_builds(db, project, &again, &all).await?;
    let ended = steps(db, judge, project, doc, &tests, &mut rows).await;
    // one that stopped short keeps what it had by then
    store::save_builds(db, &rows).await?;
    ended
}

async fn steps(db: &Db, judge: &Judge, project: &str, doc: &Doc, tests: &[&Test], rows: &mut [BuildRow]) -> Result<(), Stop> {
    generate(db, judge, project, tests, rows).await?;
    within(rows)?;
    check(tests, rows);
    validate(db, judge, project, doc, rows).await?;
    if is_starter("solution", &doc.solution.code) {
        for r in rows.iter_mut().filter(|r| r.valid == Some(true)) {
            r.message = Some("no reference solution yet".into());
        }
        return Ok(());
    }
    answer(db, judge, project, doc, tests, rows).await?;
    within(rows)?;
    grade(db, judge, project, doc, rows).await
}

/// Do the tests so far come to no more than a project may hold?
fn within(rows: &[BuildRow]) -> Result<(), Stop> {
    let total: usize = rows.iter().map(BuildRow::bytes).sum();
    if total > MAX_BYTES { Err(Stop(TOO_MUCH.into())) } else { Ok(()) }
}

/// Everything an execution printed, which decides how much its last runs had left to print.
fn printed_in_all(ex: &Execution) -> usize {
    ex.runs.iter().map(|r| r.stdout.len()).sum()
}

/// Why there is no file of what a program printed for a test, if there is not,
/// in words that go after the program's name. `kept` is what its runs printed in all.
fn unprinted(o: &RunOutput, kept: usize, room: &Room) -> Option<String> {
    if o.clean() {
        // text in the database holds every character but this one
        return o.stdout.contains('\0').then(|| "printed a zero byte (\\0), which a test cannot hold".into());
    }
    if o.outcome == "ole" && kept + (room.output_mb << 20) > MAX_BYTES {
        return Some("printed more than there is room for: the tests may come to 128 MB".into());
    }
    Some(o.ending(room))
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
        let runs: Vec<RunInput> = at
            .iter()
            .map(|&i| RunInput { id: &tests[i].id, input: Cow::Owned(format!("{}\n", tests[i].seeded())) })
            .collect();
        let source = wrap("generator", &lang, &code);
        let mut ex = judge.execute(&lang, &source, &SCRIPT, &runs).await?;
        let kept = printed_in_all(&ex);
        for &i in &at {
            let r = &mut rows[i];
            if let Some(why) = &ex.compile {
                invalid(r, format!("the test script does not compile: {}", clip(why, 2000)));
                continue;
            }
            match ex.runs.iter_mut().find(|o| o.id == r.test_id) {
                Some(o) => match unprinted(o, kept, &SCRIPT) {
                    None => r.input = std::mem::take(&mut o.stdout),
                    Some(why) => invalid(r, format!("the test script {why}")),
                },
                None => invalid(r, "the judge did not run the test script".into()),
            }
        }
        // the next script is not run for tests there is no more room for
        within(rows)?;
        done += at.len();
        store::step(db, project, "generate", done as i32).await?;
    }
    Ok(())
}

/// A test is one when it has a file. Reading the file against a declared
/// input format is off for now, with the section that declares one.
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

/// Step 2: the setter's validator, where there is one, reads every file. A test
/// it does not pass is answered by nobody.
async fn validate(db: &Db, judge: &Judge, project: &str, doc: &Doc, rows: &mut [BuildRow]) -> Result<(), Stop> {
    let v = &doc.validator;
    let filled: Vec<usize> = (0..rows.len()).filter(|&i| rows[i].valid == Some(true)).collect();
    if !v.runs() || filled.is_empty() {
        return Ok(());
    }
    store::step(db, project, "validate", 0).await?;
    let runs: Vec<RunInput> = filled
        .iter()
        .map(|&i| RunInput { id: &rows[i].test_id, input: Cow::Borrowed(&rows[i].input) })
        .collect();
    let ex = judge.execute(&v.lang, &wrap("validator", &v.lang, &v.code), &VALIDATOR, &runs).await?;
    if let Some(why) = &ex.compile {
        return Err(Stop(format!("the validator does not compile: {}", clip(why, 2000))));
    }
    for i in filled {
        let r = &mut rows[i];
        match ex.runs.iter().find(|o| o.id == r.test_id) {
            Some(o) => {
                if let Some(why) = refused(o) {
                    invalid(r, why);
                }
            }
            None => invalid(r, "the judge did not run the validator".into()),
        }
    }
    store::step(db, project, "validate", rows.len() as i32).await?;
    Ok(())
}

/// Why a validator's run does not pass the test it read, if it does not: it
/// said no, by exiting 1, or it broke.
fn refused(o: &RunOutput) -> Option<String> {
    if o.clean() {
        return None;
    }
    // Python exits 1 as well where the code around the function fails
    let said_no = o.exit == Some(1) && matches!(o.outcome.as_str(), "ok" | "re") && !o.stderr.trim().starts_with("Traceback");
    Some(if said_no { "the validator returned false".into() } else { format!("the validator {}", o.ending(&VALIDATOR)) })
}

/// Step 3: the reference solution's output for every valid test. A test
/// with its own answer keeps it, and the output is kept beside it.
async fn answer(db: &Db, judge: &Judge, project: &str, doc: &Doc, tests: &[&Test], rows: &mut [BuildRow]) -> Result<(), Stop> {
    store::step(db, project, "answer", 0).await?;
    let valid: Vec<usize> = (0..rows.len()).filter(|&i| rows[i].valid == Some(true)).collect();
    if valid.is_empty() {
        return Ok(());
    }
    let runs: Vec<RunInput> = valid
        .iter()
        .map(|&i| RunInput { id: &rows[i].test_id, input: Cow::Borrowed(&rows[i].input) })
        .collect();
    let s = &doc.solution;
    let room = Room { time_ms: doc.meta.time_ms, wall_ms: None, memory_mb: doc.meta.memory_mb, output_mb: FILE_MB };
    let mut ex = judge.execute(&s.lang, &s.code, &room, &runs).await?;
    let kept = printed_in_all(&ex);
    if let Some(why) = &ex.compile {
        return Err(Stop(format!("the reference solution does not compile: {}", clip(why, 2000))));
    }
    for &i in &valid {
        let (t, r) = (tests[i], &mut rows[i]);
        if !t.from_solution() {
            r.answer = Some(t.expected.clone());
        }
        let Some(o) = ex.runs.iter_mut().find(|o| o.id == r.test_id) else {
            if t.from_solution() {
                r.message = Some("the judge did not run the reference solution".into());
            }
            continue;
        };
        r.ms = o.ms as i32;
        r.memory_kb = o.memory_kb as i32;
        let why = unprinted(o, kept, &room);
        let text = std::mem::take(&mut o.stdout);
        if !t.from_solution() {
            r.output = Some(if text.contains('\0') { text.replace('\0', "") } else { text });
        } else if why.is_none() {
            r.answer = Some(text);
        }
        // told in place of the judge's shorter word for it, if the judge has it stop there too
        r.message = why.map(|why| format!("the reference solution {why}"));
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
            r.answer.as_ref().map(|answer| TestCase { id: &r.test_id, input: &r.input, answer })
        })
        .collect();
    if tests.is_empty() {
        return Ok(());
    }
    let s = &doc.solution;
    let got = judge
        .submit(&s.lang, &s.code, doc.meta.time_ms, doc.meta.memory_mb, &judged_by(doc), &tests)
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
    fn project_edits_match_the_browser_staleness_rules() {
        let edits: Vec<Value> =
            serde_json::from_str(include_str!("../data/build-edits.json")).unwrap();
        let mut doc = Doc::blank();
        doc.tests.push(Doc::blank().tests.remove(0));
        doc.validator.on = Some(true);
        let id = &doc.tests[0].id;
        let fingerprint_of = |d: &Doc| fingerprint(d, d.tests.iter().find(|t| &t.id == id).unwrap());
        let before = fingerprint_of(&doc);
        for edit in edits {
            let path = edit["path"].as_str().unwrap();
            let mut value = doc.to_value();
            let target = value.pointer_mut(path).unwrap();
            let original = target.clone();
            if path == "/tests" {
                target.as_array_mut().unwrap().reverse();
            } else {
                *target = edit["value"].clone();
            }
            let stale = fingerprint_of(&Doc::from_value(&value)) != before;
            assert_eq!(stale, edit["stale"].as_bool().unwrap(), "{path}");
            *value.pointer_mut(path).unwrap() = original;
            assert_eq!(fingerprint_of(&Doc::from_value(&value)), before, "{path}");
        }
    }

    #[test]
    fn a_validator_s_word_and_a_verdict_go_stale_each_by_what_decides_it() {
        let mut d = Doc::blank();
        d.validator.on = Some(true);
        let built = fingerprint(&d, &d.tests[0]);
        let since = |change: &dyn Fn(&mut Doc)| {
            let mut now = d.clone();
            change(&mut now);
            let s = stale(&built, Some(&fingerprint(&now, &now.tests[0])));
            (s.any, s.valid, s.verdict)
        };
        assert_eq!(since(&|_| {}), (false, false, false));
        assert_eq!(since(&|d| d.validator.code.push(' ')), (true, true, false));
        assert_eq!(since(&|d| d.validator.on = Some(false)), (true, true, false));
        assert_eq!(since(&|d| d.checker.builtin = "yesno".into()), (true, false, true));
        assert_eq!(since(&|d| d.solution.code.push(' ')), (true, false, true));
        assert_eq!(since(&|d| d.meta.time_ms += 1), (true, false, true));
        assert_eq!(since(&|d| d.tests[0].input = "7".into()), (true, true, true));
        // kept from before the parts had prints: good while nothing changed, and all of it stale once something has
        let old = built.split('.').next().unwrap();
        assert_eq!(stale(old, Some(&built)), Stale::default());
        assert_eq!(stale(old, Some("x.y.z")), Stale { any: true, valid: true, verdict: true });
        assert!(stale(&built, None).any);
    }

    #[test]
    fn a_test_goes_stale_when_what_builds_it_changes_and_not_a_note() {
        let mut d = Doc::blank();
        let before = fingerprint(&d, &d.tests[0]);
        d.tests[0].note = "explains the sample".into();
        d.tests[0].sample = false;
        assert_eq!(fingerprint(&d, &d.tests[0]), before);
        // a validator that is off changes nothing either, whatever is written in it
        d.validator.lang = "rust".into();
        d.validator.code = "fn valid() -> bool { false }".into();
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
        assert_eq!(unprinted(&ran("ok", "1 2\n"), 4, &SCRIPT), None);
        assert!(unprinted(&ran("ok", "1\0"), 2, &SCRIPT).unwrap().contains("zero byte"));
        let over = ran("ole", "");
        assert_eq!(unprinted(&over, 0, &SCRIPT).unwrap(), "printed more than 30 MB");
        // the tests before it left less room than one file may take
        assert!(unprinted(&over, 99 << 20, &SCRIPT).unwrap().contains("128 MB"));
    }

    #[test]
    fn a_validator_that_broke_is_not_taken_for_one_that_said_no() {
        let ran = |outcome: &str, exit: Option<i32>, stderr: &str| RunOutput {
            id: "t".into(),
            outcome: outcome.into(),
            exit,
            signal: None,
            ms: 1,
            memory_kb: 1,
            stdout: String::new(),
            stderr: stderr.into(),
        };
        assert_eq!(refused(&ran("ok", Some(0), "")), None);
        assert_eq!(refused(&ran("re", Some(1), "n is 0")).unwrap(), "the validator returned false");
        assert!(refused(&ran("re", Some(1), "Traceback\nNameError: x")).unwrap().ends_with("NameError: x\nTraceback\nNameError: x"));
        assert!(refused(&ran("re", Some(3), "")).unwrap().contains("exited with code 3"));
        assert!(refused(&ran("tle", None, "")).unwrap().contains("time limit of 10 s"));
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
        assert!(source(&d).contains("return check(inp, ans) ?"));
        let answer = fingerprint(&d, &d.tests[0]);
        // one written before there were streams is still handed the files as lines
        d.checker.reads.clear();
        assert!(source(&d).contains("aoj_file(\"output.txt\")"));
        assert_ne!(fingerprint(&d, &d.tests[0]), answer);
    }
}
