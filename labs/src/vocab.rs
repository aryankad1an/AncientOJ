//! What `frontend/data/labs.json` says: the defaults, the program frames, the
//! alphabets and the shipped checkers. The file is built into the binary, so
//! the browser and the service never disagree about a starter.

use std::collections::HashMap;
use std::sync::OnceLock;

use serde::Deserialize;

const LABS_JSON: &str = include_str!(concat!(env!("CARGO_MANIFEST_DIR"), "/data/labs.json"));
/// What the problem page and Labs share: here, how long a sample may be.
const JUDGE_JSON: &str = include_str!(concat!(env!("CARGO_MANIFEST_DIR"), "/data/judge.json"));

#[derive(Clone, Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Defaults {
    pub time_ms: i64,
    pub memory_mb: i64,
    pub max_tests: usize,
}

/// The most of each thing a member may keep. A length is in characters, unless it says bytes.
#[derive(Clone, Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Limits {
    pub projects: usize,
    /// of one account's projects, how many may be building at once
    pub builds: usize,
    pub built_bytes: usize,
    pub title: usize,
    pub origin: usize,
    pub prose: usize,
    pub note: usize,
    pub typed_bytes: usize,
    pub code_bytes: usize,
    pub fields: usize,
    pub coauthors: usize,
}

#[derive(Clone, Debug, Deserialize)]
pub struct Frame {
    pub head: String,
    pub body: String,
    pub tail: String,
}

#[derive(Clone, Debug, Deserialize)]
#[allow(dead_code)] // input validation is off for now: see `check` in build.rs
pub struct Alphabet {
    pub id: String,
    pub chars: String,
}

#[derive(Clone, Debug, Deserialize)]
pub struct Builtin {
    pub id: String,
}

#[derive(Clone, Debug, Deserialize)]
pub struct Tab {
    pub id: String,
    pub label: String,
}

#[derive(Clone, Debug, Deserialize)]
pub struct Files {
    #[serde(rename = "maxBytes")]
    pub max_bytes: usize,
    #[serde(rename = "totalBytes")]
    pub total_bytes: usize,
    #[serde(rename = "maxFiles")]
    pub max_files: usize,
    pub types: Vec<String>,
}

#[derive(Debug, Deserialize)]
pub struct Labs {
    pub defaults: Defaults,
    pub limits: Limits,
    pub tabs: Vec<Tab>,
    pub files: Files,
    pub builtins: Vec<Builtin>,
    #[allow(dead_code)] // input validation is off for now: see `check` in build.rs
    pub alphabets: Vec<Alphabet>,
    /// kind → language → frame; the kind's earlier shapes sit beside it
    pub frames: HashMap<String, HashMap<String, Frame>>,
}

pub fn labs() -> &'static Labs {
    static L: OnceLock<Labs> = OnceLock::new();
    L.get_or_init(|| serde_json::from_str(LABS_JSON).expect("data/labs.json parses"))
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Shared {
    sample_bytes: usize,
}

/// The longest file a sample may have, and so how much of any test's file is
/// shown: what a page cuts short is never what the statement prints.
pub fn sample_bytes() -> usize {
    static N: OnceLock<usize> = OnceLock::new();
    *N.get_or_init(|| {
        let shared: Shared = serde_json::from_str(JUDGE_JSON).expect("data/judge.json parses");
        shared.sample_bytes
    })
}

pub fn defaults() -> &'static Defaults {
    &labs().defaults
}

pub fn limits() -> &'static Limits {
    &labs().limits
}

pub const LANGUAGES: [&str; 4] = ["cpp20", "python3", "java17", "rust"];

fn join(f: &Frame) -> String {
    [f.head.as_str(), f.body.as_str(), f.tail.as_str()]
        .into_iter()
        .filter(|s| !s.is_empty())
        .collect::<Vec<_>>()
        .join("\n")
}

/// The whole function a kind of program starts as, in a language.
pub fn starter(kind: &str, lang: &str) -> String {
    labs()
        .frames
        .get(kind)
        .and_then(|l| l.get(lang))
        .map(join)
        .unwrap_or_default()
}

/// Has nothing been written yet: no code, or only the signature and the comments
/// every program of its kind starts as? The starters from before were working programs.
pub fn is_blank(kind: &str, code: &str) -> bool {
    let written = code.trim();
    written.is_empty() || LANGUAGES.iter().any(|lang| written == starter(kind, lang).trim())
}

/// Only a complete shipped program is safe to treat as untouched.
pub fn is_starter(kind: &str, code: &str) -> bool {
    let written = code.trim();
    if written.is_empty() {
        return true;
    }
    labs()
        .frames
        .iter()
        .filter(|(k, _)| k.starts_with(kind))
        .flat_map(|(_, by_lang)| by_lang.values())
        .any(|f| written == join(f).trim())
}

#[allow(dead_code)] // input validation is off for now: see `check` in build.rs
pub fn alphabet(id: &str) -> &'static str {
    let a = &labs().alphabets;
    a.iter()
        .find(|x| x.id == id)
        .unwrap_or(&a[0])
        .chars
        .as_str()
}

#[allow(dead_code)] // input validation is off for now: see `check` in build.rs
pub fn is_alphabet(id: &str) -> bool {
    labs().alphabets.iter().any(|a| a.id == id)
}

pub fn builtin(id: &str) -> Option<&'static Builtin> {
    labs().builtins.iter().find(|b| b.id == id)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_starter_is_a_starter_in_every_language_and_an_edit_is_not() {
        for kind in ["checker", "validator", "generator", "solution"] {
            for lang in LANGUAGES {
                let s = starter(kind, lang);
                assert!(!is_starter(kind, &format!("// mine\n{s}")), "{kind} {lang}");
                assert!(is_starter(kind, &s), "{kind} {lang}");
                assert!(!is_starter(kind, &format!("{s}\n// mine")), "{kind} {lang}");
            }
        }
        assert!(is_starter("solution", "  \n"));
    }
}
