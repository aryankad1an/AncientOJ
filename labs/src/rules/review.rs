//! Whether each section has what it needs (`review` in
//! `frontend/lib/projects/rules.ts`), and whether a project can be published.

use std::collections::{HashMap, HashSet};
use std::sync::OnceLock;

use regex::Regex;
use serde::Serialize;

use crate::model::{Doc, Test};
use crate::vocab::{self, is_starter};

#[derive(Clone, Debug, Serialize)]
pub struct Section {
    pub id: String,
    pub label: String,
    pub done: bool,
}

/// Must it be put right before the project is published?
#[derive(Clone, Copy, Debug, PartialEq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Level {
    Error,
    /// about something optional: the project publishes with it
    Warning,
}

/// One thing the checks found, and the section it is fixed in.
#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct Missing {
    pub level: Level,
    pub code: &'static str,
    #[serde(rename = "testId")]
    pub test_id: Option<String>,
    pub section: String,
    #[serde(rename = "where")]
    pub at: String,
    pub text: String,
}

/// What a build left for one test, as far as the rules care.
#[derive(Clone, Debug, Default)]
pub struct Built {
    pub stale: crate::build::Stale,
    /// the script printed something
    pub has_input: bool,
    /// the bytes of its longer file, input or answer
    pub longest: usize,
    pub answered: bool,
    pub valid: Option<bool>,
    pub fault: Option<String>,
    pub verdict: Option<String>,
    pub message: Option<String>,
}

/// The names of the pictures a piece of Markdown places. A size may follow the
/// name, `![](tree.png =300x200)`, as the page reads it (frontend/lib/markdown.ts).
pub fn picture_refs(text: &str) -> Vec<String> {
    static MD: OnceLock<Regex> = OnceLock::new();
    let re = MD.get_or_init(|| {
        Regex::new(r#"!\[([^\[\]]{0,500})\]\(([^)\s]{1,2000})(?:\s{1,20}"([^"]{0,500})")?(?:\s{1,20}=\d{0,4}x\d{0,4})?\)"#).unwrap()
    });
    prose_lines(text)
        .into_iter()
        .flat_map(|line| re.captures_iter(line))
        .filter_map(|c| c.get(2))
        .map(|m| m.as_str().trim().to_string())
        .filter(|n| !n.is_empty())
        .collect()
}

/// The lines whose pictures the page draws. In code, display maths, tables, headings, lists and
/// quotes it leaves the Markdown as typed. This is `parseMarkdown`'s walk in
/// frontend/lib/markdown.ts; frontend/data/picture-examples.json holds the two to the same answers.
fn prose_lines(text: &str) -> Vec<&str> {
    static OTHER: OnceLock<Regex> = OnceLock::new();
    static MATHS: OnceLock<Regex> = OnceLock::new();
    static RULE: OnceLock<Regex> = OnceLock::new();
    let other = OTHER.get_or_init(|| Regex::new(r"^(?:#{1,3}\s+|\s*[-*+]\s+|\s*[0-9]+[.)]\s+|>)").unwrap());
    let maths = MATHS.get_or_init(|| Regex::new(r"^\s*\$\$.*\$\$\s*$").unwrap());
    let rule = RULE.get_or_init(|| {
        let cell = r"\s*(?::?-{2,}:?|:-:?|-:)\s*";
        Regex::new(&format!(r"^\s*\|?(?:{cell}\|)+{cell}\|?\s*$|^\s*\|{cell}\|\s*$")).unwrap()
    });
    let mut out = Vec::new();
    let mut lines = text.lines().peekable();
    while let Some(line) = lines.next() {
        let trimmed = line.trim();
        if trimmed.starts_with("```") {
            lines.by_ref().find(|l| l.trim().starts_with("```"));
        } else if trimmed.starts_with("$$") {
            if !maths.is_match(line) {
                lines.by_ref().find(|l| l.contains("$$"));
            }
        } else if line.contains('|') && lines.peek().is_some_and(|next| rule.is_match(next.trim())) {
            while lines.next_if(|l| l.contains('|') && !l.trim().is_empty()).is_some() {}
        } else if !other.is_match(line) {
            out.push(line);
        }
    }
    out
}

pub fn missing_pictures(doc: &Doc, files: &[String]) -> Vec<String> {
    let have: HashSet<&str> = files.iter().map(String::as_str).collect();
    let p = &doc.doc;
    let mut out = Vec::new();
    for text in [&p.statement, &p.input, &p.output, &p.notes] {
        for name in picture_refs(text) {
            if !have.contains(name.as_str()) && !out.contains(&name) {
                out.push(name);
            }
        }
    }
    out
}

/// Has the test something to run: an input typed out, or a script?
fn written(t: &Test) -> bool {
    !if t.scripted() { &t.code } else { &t.input }.trim().is_empty()
}

/// Has the test a file: typed out, or printed by its script at the last build?
fn has_input(t: &Test, built: &HashMap<String, Built>) -> bool {
    if t.scripted() {
        built.get(&t.id).is_some_and(|b| b.has_input)
    } else {
        !t.input.trim().is_empty()
    }
}

/// Did the test's script print no test at its last build? A typed test is one
/// once it has a file; what its build says of it is readiness's to report.
fn rejected(t: &Test, built: &HashMap<String, Built>) -> bool {
    t.scripted() && built.get(&t.id).is_some_and(|b| b.valid == Some(false))
}

fn has_sample(doc: &Doc, built: &HashMap<String, Built>) -> bool {
    doc.tests
        .iter()
        .any(|t| t.sample && (has_input(t, built) || !t.expected.trim().is_empty()))
}

/// Is it a sample with a file the page would cut short? The statement prints
/// samples whole, so they are kept to what can be read there.
fn too_long(t: &Test, b: Option<&Built>) -> bool {
    let typed = if t.scripted() { 0 } else { t.input.len() }.max(if t.from_solution() { 0 } else { t.expected.len() });
    t.sample && typed.max(b.filter(|b| !b.stale.any).map_or(0, |b| b.longest)) > vocab::sample_bytes()
}

pub fn review(doc: &Doc, files: &[String], built: &HashMap<String, Built>) -> Vec<Section> {
    let invalid = doc.tests.iter().any(|t| rejected(t, built));
    let checker = &doc.checker;
    let done = |id: &str| -> bool {
        match id {
            "overview" => {
                !doc.meta.title.trim().is_empty()
                    && (100..=10_000).contains(&doc.meta.time_ms)
                    && (16..=1024).contains(&doc.meta.memory_mb)
            }
            "statement" => {
                !doc.doc.statement.trim().is_empty()
                    && !doc.doc.input.trim().is_empty()
                    && !doc.doc.output.trim().is_empty()
            }
            "files" => missing_pictures(doc, files).is_empty(),
            "solution" => !is_starter("solution", &doc.solution.code),
            "tests" => {
                !doc.tests.is_empty()
                    && has_sample(doc, built)
                    && !invalid
                    && doc.tests.iter().all(written)
            }
            "checker" => {
                if checker.mode == "custom" {
                    !vocab::is_blank("checker", &checker.code)
                } else {
                    vocab::builtin(&checker.builtin).is_some()
                        && (checker.builtin != "rcmp" || checker.tolerance().is_some())
                }
            }
            _ => true,
        }
    };
    vocab::labs()
        .tabs
        .iter()
        .map(|t| Section {
            id: t.id.clone(),
            label: t.label.clone(),
            done: done(&t.id),
        })
        .collect()
}

/// How many sections are done, of how many: the project list's measure.
pub fn progress_of(doc: &Doc, files: &[String], built: &HashMap<String, Built>) -> (usize, usize) {
    let sections = review(doc, files, built);
    (sections.iter().filter(|s| s.done).count(), sections.len())
}

/// What a section that is not done is missing, in a word the setter acts on.
fn why(id: &str) -> &'static str {
    match id {
        "overview" => "give it a title, 100–10000 ms and 16–1024 MB",
        "statement" => "write the statement, the input and the output",
        "solution" => "write the reference solution",
        "checker" => "pick a shipped checker and give the reals a tolerance, or write your own: as it starts out it accepts nothing",
        _ => "not done",
    }
}

/// What the set of tests is missing as a whole; what one of them is missing is
/// said of that test.
fn unready_tests(doc: &Doc) -> Vec<String> {
    let mut out = Vec::new();
    if doc.tests.is_empty() {
        out.push("this problem has no tests".into());
    }
    if !doc.tests.iter().any(|t| t.sample) {
        out.push("this problem has no sample: turn “sample” on in a small test’s row".into());
    }
    out
}

/// Everything between a project and publishing: the sections, then every
/// test's build. After those comes what is only worth a look.
pub fn readiness(doc: &Doc, files: &[String], built: &HashMap<String, Built>) -> Vec<Missing> {
    let mut out: Vec<Missing> = review(doc, files, built)
        .into_iter()
        .filter(|s| !s.done)
        .flat_map(|s| {
            let said = match s.id.as_str() {
                "files" => missing_pictures(doc, files)
                    .iter()
                    .map(|name| format!("the statement places {name}, which is not in Files"))
                    .collect(),
                "tests" => unready_tests(doc),
                id => vec![why(id).to_string()],
            };
            said.into_iter().map(move |text| Missing {
                level: Level::Error,
                code: "section",
                test_id: None,
                section: s.id.clone(),
                at: s.label.clone(),
                text,
            })
        })
        .collect();
    let mut ids = HashSet::new();
    let (mut samples, mut rest) = (0, 0);
    for t in &doc.tests {
        // as Labs calls them: S1 and on for the samples, T1 and on for the rest
        let (kind, n) = if t.sample { ('S', &mut samples) } else { ('T', &mut rest) };
        *n += 1;
        let name = format!("{kind}{n}");
        let test = |code: &'static str, text: String| Missing {
            level: Level::Error,
            code,
            test_id: Some(t.id.clone()),
            section: "tests".into(),
            at: name.clone(),
            text,
        };
        if !ids.insert(&t.id) {
            out.push(test("duplicate", "two tests have the same id".into()));
            continue;
        }
        if too_long(t, built.get(&t.id)) {
            out.push(test("sampleSize", "too long to be a sample: turn “sample” off, or make it smaller".into()));
        }
        if !written(t) {
            out.push(test("empty", if t.scripted() { "has no script" } else { "has no input" }.into()));
            continue;
        }
        let Some(b) = built.get(&t.id) else {
            out.push(test("run", "not run yet".into()));
            continue;
        };
        if b.stale.any {
            out.push(test("run", "changed since it was last run".into()));
        } else if b.valid != Some(true) {
            out.push(test("invalid", b.fault.clone().unwrap_or_else(|| "not a valid test".into())));
        } else if !b.answered {
            let why = b.message.clone().unwrap_or_else(|| "has no answer".into());
            out.push(test("answer", why));
        } else if b.verdict.as_deref() != Some("AC") {
            let v = b.verdict.clone().unwrap_or_else(|| "no verdict".into());
            let said = b.message.as_deref().map(|m| format!(": {m}")).unwrap_or_default();
            out.push(test("verdict", if v == "WA" {
                "the checker returned false on the reference solution’s output".into()
            } else {
                format!("the reference solution gets {v}{said}")
            }));
        }
    }
    let unchecked = if !doc.validator.runs() {
        Some("it is off, so nothing checks that the tests follow the input format")
    } else if vocab::is_blank("validator", &doc.validator.code) {
        Some("nothing is written in it yet, so it finds every test valid")
    } else {
        None
    };
    if let Some(text) = unchecked {
        out.push(Missing {
            level: Level::Warning,
            code: "optional",
            test_id: None,
            section: "validator".into(),
            at: "Validator".into(),
            text: text.into(),
        });
    }
    out
}

/// Does nothing that was found stand in the way of publishing?
pub fn ready(found: &[Missing]) -> bool {
    found.iter().all(|m| m.level == Level::Warning)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::model::Program;

    #[test]
    fn a_picture_is_needed_where_the_page_draws_one() {
        #[derive(serde::Deserialize)]
        struct Example {
            text: String,
            pictures: Vec<String>,
        }
        let examples: Vec<Example> =
            serde_json::from_str(include_str!("../../data/picture-examples.json")).unwrap();
        for e in examples {
            assert_eq!(picture_refs(&e.text), e.pictures, "{}", e.text);
        }
    }

    fn ready_doc() -> Doc {
        let mut d = Doc::blank();
        d.meta.title = "Sum".into();
        d.doc.statement = "Add.".into();
        d.doc.input = "n".into();
        d.doc.output = "the sum".into();
        d.solution = Program { lang: "python3".into(), code: "print(1)".into() };
        d.tests[0].input = "5".into();
        d.validator.on = Some(true);
        d.validator.code = "bool valid() { int n; return bool(cin >> n); }".into();
        d
    }

    fn built_ok(d: &Doc) -> HashMap<String, Built> {
        d.tests
            .iter()
            .map(|t| {
                let b = Built { answered: true, valid: Some(true), verdict: Some("AC".into()), ..Built::default() };
                (t.id.clone(), b)
            })
            .collect()
    }

    #[test]
    fn a_blank_project_has_only_the_sections_that_need_nothing_done() {
        let d = Doc::blank();
        let done: Vec<_> = review(&d, &[], &HashMap::new())
            .into_iter()
            .filter(|s| s.done)
            .map(|s| s.id)
            .collect();
        assert_eq!(done, ["validator", "checker", "files"]);
    }

    #[test]
    fn a_checker_of_the_setter_s_own_is_done_once_it_is_written() {
        let mut d = ready_doc();
        d.checker.mode = "custom".into();
        // in another language than the one it is in, as switching leaves nothing written either
        for blank in ["\n".into(), vocab::starter("checker", "cpp20"), vocab::starter("checker", "rust")] {
            d.checker.code = blank;
            assert_eq!(readiness(&d, &[], &built_ok(&d)).len(), 1, "{}", d.checker.code);
        }
        // what checkers started as before compares words, which is a checker
        d.checker.code = vocab::starter("checkerWords", "cpp20");
        assert_eq!(readiness(&d, &[], &built_ok(&d)), []);
    }

    #[test]
    fn a_validator_that_is_on_with_nothing_written_is_worth_a_look() {
        let mut d = ready_doc();
        d.validator.code = vocab::starter("validator", "cpp20");
        let got = readiness(&d, &[], &built_ok(&d));
        assert_eq!(got.iter().map(|m| (m.level, m.section.as_str())).collect::<Vec<_>>(), [(Level::Warning, "validator")]);
    }

    #[test]
    fn a_validator_from_before_the_switch_is_on_once_it_was_written() {
        let old = crate::vocab::labs().frames["validatorOld"]["cpp20"].body.clone();
        let mut v = Doc::blank().validator;
        v.on = None;
        v.code = format!("{}\n{old}", crate::vocab::labs().frames["validatorOld"]["cpp20"].head);
        assert!(!v.runs());
        v.code.push_str("\n// mine");
        assert!(v.runs());
        v.reads.clear();
        assert!(!v.runs());
    }

    #[test]
    fn a_finished_and_built_project_is_ready_with_or_without_a_validator() {
        let mut d = ready_doc();
        assert_eq!(readiness(&d, &[], &built_ok(&d)), []);
        d.validator = Doc::blank().validator;
        let got = readiness(&d, &[], &built_ok(&d));
        assert_eq!(got.iter().map(|m| (m.level, m.section.as_str())).collect::<Vec<_>>(), [(Level::Warning, "validator")]);
        assert!(ready(&got));
        d.meta.title.clear();
        assert!(!ready(&readiness(&d, &[], &built_ok(&d))));
    }

    #[test]
    fn readiness_names_each_test_that_is_unbuilt_stale_invalid_or_failing() {
        let mut d = ready_doc();
        for _ in 0..3 {
            let mut t = d.tests[0].clone();
            t.id = crate::model::new_id(7);
            t.sample = false;
            d.tests.push(t);
        }
        let mut built = built_ok(&d);
        built.remove(&d.tests[0].id);
        built.get_mut(&d.tests[1].id).unwrap().stale.any = true;
        built.get_mut(&d.tests[2].id).unwrap().verdict = Some("WA".into());
        built.get_mut(&d.tests[3].id).unwrap().valid = Some(false);
        let got: Vec<_> = readiness(&d, &[], &built).into_iter().map(|m| (m.at, m.text)).collect();
        assert_eq!(got[0], ("S1".into(), "not run yet".into()));
        assert_eq!(got[1].0, "T1");
        assert_eq!(got[2], ("T2".into(), "the checker returned false on the reference solution’s output".into()));
        assert_eq!(got[3], ("T3".into(), "not a valid test".into()));
    }

    #[test]
    fn readiness_says_that_there_is_no_sample_and_which_test_is_empty() {
        let mut d = ready_doc();
        let built = built_ok(&d);
        d.tests[0].sample = false;
        let got = readiness(&d, &[], &built);
        assert!(got.len() == 1 && got[0].at == "Tests" && got[0].text.contains("no sample"), "{got:?}");
        d.tests[0].sample = true;
        d.tests[0].input = " \n".into();
        let got: Vec<_> = readiness(&d, &[], &HashMap::new()).into_iter().map(|m| (m.at, m.text)).collect();
        assert_eq!(got, [("S1".into(), "has no input".into())]);
    }

    #[test]
    fn a_sample_the_page_would_cut_short_is_not_ready_and_a_long_test_is() {
        let mut d = ready_doc();
        let mut built = built_ok(&d);
        built.get_mut(&d.tests[0].id).unwrap().longest = 1025;
        let got = readiness(&d, &[], &built);
        assert!(got.len() == 1 && got[0].text.starts_with("too long to be a sample"), "{got:?}");
        built.get_mut(&d.tests[0].id).unwrap().longest = 1024;
        assert_eq!(readiness(&d, &[], &built), []);
        d.tests[0].input = "5".repeat(1025);
        assert_eq!(readiness(&d, &[], &built).len(), 1);
        d.tests[0].sample = false;
        assert!(readiness(&d, &[], &built).iter().all(|m| !m.text.contains("too long")));
    }

    #[test]
    fn a_picture_the_statement_places_must_be_in_files() {
        let mut d = ready_doc();
        d.doc.statement = "See ![a tree](tree.png) and ![](x.svg \"cap\").".into();
        d.doc.notes = "![](fig.png) and ![](tree.png \"cap\" =300x) again, ![](map.png =20x30)".into();
        assert_eq!(missing_pictures(&d, &["x.svg".into()]), ["tree.png", "fig.png", "map.png"]);
        let got = readiness(&d, &["x.svg".into(), "fig.png".into(), "map.png".into()], &built_ok(&d));
        assert!(got.len() == 1 && got[0].text.contains("tree.png"), "{got:?}");
    }
}
