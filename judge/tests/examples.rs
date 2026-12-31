//! Every example solution gets the verdict its file is named after (PRD J2–J5),
//! with the limits reported where a run was stopped at one.

mod common;

use std::fs;
use std::path::Path;

use judge::model::{Solution, Submit, Verdict};
use judge::store::new_id;
use judge::worker::{Env, evaluate};

fn verdict_named(stem: &str) -> Verdict {
    serde_json::from_value(serde_json::Value::String(stem.to_uppercase())).unwrap()
}

/// What is wrong with how `file` was judged, if anything.
fn misjudged(problem: &serde_json::Value, file: &Path) -> Option<String> {
    let (stem, ext) = (file.file_stem()?.to_str()?, file.extension()?.to_str()?);
    let language = match ext {
        "cpp" => "cpp20",
        "py" => "python3",
        "java" => "java17",
        "rs" => "rust",
        _ => return None,
    };
    let mut body = problem.clone();
    body["language"] = language.into();
    body["source"] = fs::read_to_string(file).unwrap().into();
    let sub: Submit = serde_json::from_value(body).unwrap();

    let env = Env {
        cgroups: common::cgroups(),
        work: &common::work(),
        uid: common::UID,
        overrun_ms: 60_000,
    };
    let id = new_id();
    let mut s = Solution::new(id.clone(), sub.language, sub.tests.len());
    evaluate(&env, &id, &sub, &mut |ev| s.apply(ev));
    s.finish();

    let want = verdict_named(stem);
    let name = file.display();
    if s.verdict != Some(want) {
        return Some(format!("{name}: got {:?}, {:?}", s.verdict, s));
    }
    let failed = s.failed_on.map(|i| &s.cases[i - 1]);
    let wrong = match want {
        Verdict::AC => (s.cases.len() != sub.tests.len()).then_some("not every test ran"),
        Verdict::CE => {
            (!s.cases.is_empty() || s.message.is_none()).then_some("ran tests, or no message")
        }
        Verdict::TLE => (failed?.ms != sub.time_ms).then_some("time is not the limit"),
        Verdict::MLE => {
            (failed?.memory_kb != sub.memory_mb * 1024).then_some("memory is not the limit")
        }
        Verdict::RE => failed?.message.is_none().then_some("no reason given"),
        Verdict::WA | Verdict::SK => None,
    };
    wrong.map(|w| format!("{name}: {w}: {s:?}"))
}

#[test]
fn every_example_gets_the_verdict_it_is_named_after() {
    let root = Path::new(env!("CARGO_MANIFEST_DIR")).join("examples");
    let mut tried = 0;
    let mut wrong = Vec::new();
    for problem_dir in fs::read_dir(&root).unwrap() {
        let dir = problem_dir.unwrap().path();
        let problem: serde_json::Value =
            serde_json::from_str(&fs::read_to_string(dir.join("problem.json")).unwrap()).unwrap();
        let mut files: Vec<_> = fs::read_dir(&dir)
            .unwrap()
            .map(|e| e.unwrap().path())
            .collect();
        files.sort();
        for file in files {
            if file.extension().is_some_and(|e| e == "cpp" || e == "py" || e == "java" || e == "rs") {
                tried += 1;
                wrong.extend(misjudged(&problem, &file));
            }
        }
    }
    assert!(tried >= 24, "only {tried} examples found");
    assert!(wrong.is_empty(), "\n{}", wrong.join("\n\n"));
}
