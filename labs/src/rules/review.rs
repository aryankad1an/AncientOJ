//! Whether each section has what it needs (`review` in
//! `frontend/lib/projects/rules.ts`), and whether a project can be published.

use std::collections::{HashMap, HashSet};
use std::sync::OnceLock;

use regex::Regex;
use serde::Serialize;

use super::parse_tags;
use super::validate::validate;
use super::verify::{verify_bounds, verify_facts, verify_format, verify_sums};
use crate::model::{Doc, Test};
use crate::vocab::{self, is_starter};

#[derive(Clone, Debug, Serialize)]
pub struct Section {
    pub id: String,
    pub label: String,
    pub done: bool,
}

/// One thing between a project and publishing, and the section it is fixed in.
#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct Missing {
    pub section: String,
    #[serde(rename = "where")]
    pub at: String,
    pub text: String,
}

/// What a build left for one test, as far as the rules care.
#[derive(Clone, Debug, Default)]
pub struct Built {
    pub stale: bool,
    /// the script printed something
    pub has_input: bool,
    pub answered: bool,
    pub valid: Option<bool>,
    pub fault: Option<String>,
    pub verdict: Option<String>,
    pub message: Option<String>,
}

/// The names of the pictures a piece of prose places, in its own language.
pub fn picture_refs(text: &str, mode: &str) -> Vec<String> {
    static MD: OnceLock<Regex> = OnceLock::new();
    static TEX: OnceLock<Regex> = OnceLock::new();
    let re = if mode == "latex" {
        TEX.get_or_init(|| Regex::new(r"\\includegraphics\s*(?:\[[^\]]*\])?\s*\{([^}]*)\}").unwrap())
    } else {
        MD.get_or_init(|| {
            Regex::new(r#"!\[([^\[\]]{0,500})\]\(([^)\s]{1,2000})(?:\s{1,20}"([^"]{0,500})")?\)"#).unwrap()
        })
    };
    let group = if mode == "latex" { 1 } else { 2 };
    re.captures_iter(text)
        .filter_map(|c| c.get(group))
        .map(|m| m.as_str().trim().to_string())
        .filter(|n| !n.is_empty())
        .collect()
}

pub fn missing_pictures(doc: &Doc, files: &[String]) -> Vec<String> {
    let have: HashSet<&str> = files.iter().map(String::as_str).collect();
    let p = &doc.doc;
    let mut out = Vec::new();
    for (field, text) in [
        ("statement", &p.statement),
        ("input", &p.input),
        ("output", &p.output),
        ("notes", &p.notes),
    ] {
        let mode = p.modes.get(field).map(String::as_str).unwrap_or("markdown");
        for name in picture_refs(text, mode) {
            if !have.contains(name.as_str()) && !out.contains(&name) {
                out.push(name);
            }
        }
    }
    out
}

/// Has the test a file: typed out, or printed by its script at the last build?
fn has_input(t: &Test, built: &HashMap<String, Built>) -> bool {
    if t.scripted() {
        built.get(&t.id).is_some_and(|b| b.has_input)
    } else {
        !t.input.trim().is_empty()
    }
}

/// Is the test's file one the format rejects? A typed file is read here; a
/// printed one goes by what its build found.
fn rejected(doc: &Doc, t: &Test, built: &HashMap<String, Built>) -> bool {
    if t.scripted() {
        built.get(&t.id).is_some_and(|b| b.valid == Some(false))
    } else {
        !t.input.trim().is_empty() && !validate(&t.input, &doc.format, &doc.bounds, &doc.sums).ok()
    }
}

fn has_sample(doc: &Doc, built: &HashMap<String, Built>) -> bool {
    doc.tests
        .iter()
        .any(|t| t.sample && (has_input(t, built) || !t.expected.trim().is_empty()))
}

pub fn review(doc: &Doc, files: &[String], built: &HashMap<String, Built>) -> Vec<Section> {
    let format_ok = verify_format(&doc.format, &doc.bounds).is_empty();
    let invalid = format_ok && doc.tests.iter().any(|t| rejected(doc, t, built));
    let checker = &doc.checker;
    let done = |id: &str| -> bool {
        match id {
            "overview" => {
                !doc.meta.title.trim().is_empty()
                    && !parse_tags(&doc.meta.tags).is_empty()
                    && doc.meta.time_ms > 0
                    && doc.meta.memory_mb > 0
            }
            "statement" => {
                !doc.doc.statement.trim().is_empty()
                    && !doc.doc.input.trim().is_empty()
                    && !doc.doc.output.trim().is_empty()
            }
            "files" => missing_pictures(doc, files).is_empty(),
            "constraints" => {
                !doc.bounds.is_empty()
                    && verify_bounds(&doc.bounds).is_empty()
                    && verify_sums(&doc.sums, &doc.bounds).is_empty()
                    && verify_facts(&doc.facts).is_empty()
            }
            "format" => format_ok && !(doc.validator.on && is_starter("validator", &doc.validator.code)),
            "solution" => !is_starter("solution", &doc.solution.code),
            "tests" => {
                !doc.tests.is_empty()
                    && has_sample(doc, built)
                    && !invalid
                    && doc.tests.iter().all(|t| {
                        if t.scripted() {
                            !is_starter("generator", &t.code)
                        } else {
                            !t.input.trim().is_empty()
                        }
                    })
            }
            "checker" => {
                if checker.mode == "custom" {
                    !is_starter("checker", &checker.code) && !checker.note.trim().is_empty()
                } else {
                    vocab::builtin(&checker.builtin).is_some()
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
        "overview" => "give it a title, at least one tag, and time and memory limits",
        "statement" => "write the statement, the input and the output",
        "files" => "the statement places a picture that is not in Files",
        "constraints" => "fix the ranges, sums or facts the verifier reports",
        "format" => "fix the input format, or write the validator you turned on",
        "solution" => "write the reference solution",
        "tests" => "every test needs an input or a script, at least one sample, and a valid file",
        "checker" => "write the custom checker and say what counts as valid",
        _ => "not done",
    }
}

/// Everything between a project and publishing: the sections, then every
/// test's build.
pub fn readiness(doc: &Doc, files: &[String], built: &HashMap<String, Built>) -> Vec<Missing> {
    let mut out: Vec<Missing> = review(doc, files, built)
        .into_iter()
        .filter(|s| !s.done)
        .map(|s| Missing {
            text: why(&s.id).into(),
            section: s.id,
            at: s.label,
        })
        .collect();
    let test = |at: String, text: String| Missing {
        section: "tests".into(),
        at,
        text,
    };
    for (i, t) in doc.tests.iter().enumerate() {
        let at = format!("test {}", i + 1);
        let Some(b) = built.get(&t.id) else {
            out.push(test(at, "not built yet".into()));
            continue;
        };
        if b.stale {
            out.push(test(at, "edited since the last build — build again".into()));
        } else if b.valid == Some(false) {
            out.push(test(at, b.fault.clone().unwrap_or_else(|| "not a valid test".into())));
        } else if !b.answered {
            let why = b.message.clone().unwrap_or_else(|| "has no answer".into());
            out.push(test(at, why));
        } else if b.verdict.as_deref() != Some("AC") {
            let v = b.verdict.clone().unwrap_or_else(|| "no verdict".into());
            let said = b.message.as_deref().map(|m| format!(": {m}")).unwrap_or_default();
            out.push(test(at, format!("the reference solution gets {v}{said}")));
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::model::{Field, Program};

    fn ready_doc() -> Doc {
        let mut d = Doc::blank();
        d.meta.title = "Sum".into();
        d.meta.tags = "math".into();
        d.doc.statement = "Add.".into();
        d.doc.input = "n".into();
        d.doc.output = "the sum".into();
        d.bounds[0].hi = "100".into();
        d.solution = Program { lang: "python3".into(), code: "print(1)".into() };
        d.tests[0].input = "5".into();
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
        assert_eq!(done, ["checker", "format", "files"]);
    }

    #[test]
    fn a_finished_and_built_project_is_ready() {
        let d = ready_doc();
        assert_eq!(readiness(&d, &[], &built_ok(&d)), []);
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
        built.get_mut(&d.tests[1].id).unwrap().stale = true;
        built.get_mut(&d.tests[2].id).unwrap().verdict = Some("WA".into());
        built.get_mut(&d.tests[3].id).unwrap().valid = Some(false);
        let got: Vec<_> = readiness(&d, &[], &built).into_iter().map(|m| (m.at, m.text)).collect();
        assert_eq!(got[0], ("test 1".into(), "not built yet".into()));
        assert_eq!(got[1].0, "test 2");
        assert_eq!(got[2], ("test 3".into(), "the reference solution gets WA".into()));
        assert_eq!(got[3], ("test 4".into(), "not a valid test".into()));
    }

    #[test]
    fn a_picture_the_statement_places_must_be_in_files() {
        let mut d = ready_doc();
        d.doc.statement = "See ![a tree](tree.png) and ![](x.svg \"cap\").".into();
        d.doc.modes.insert("notes".into(), "latex".into());
        d.doc.notes = r"\includegraphics[width=3cm]{ fig.png }".into();
        assert_eq!(missing_pictures(&d, &["x.svg".into()]), ["tree.png", "fig.png"]);
    }

    #[test]
    fn a_test_the_format_rejects_keeps_the_tests_section_open() {
        let mut d = ready_doc();
        d.format = vec![Field { names: "n".into(), ..Field::new("ints") }];
        d.tests[0].input = "500".into();
        let tests = review(&d, &[], &HashMap::new()).into_iter().find(|s| s.id == "tests").unwrap();
        assert!(!tests.done);
    }
}
