//! The rules a project is checked by, ported from `frontend/lib/labs` and
//! `frontend/lib/projects/rules.ts` with the same messages. The browser runs
//! its copy as the setter types; this one decides what is built and published.

pub mod review;
#[allow(dead_code)] // input validation is off for now: see `check` in build.rs
pub mod validate;
#[allow(dead_code)] // input validation is off for now: see `check` in build.rs
pub mod verify;

use std::sync::OnceLock;

use regex::Regex;

use crate::model::Field;

fn re(cell: &'static OnceLock<Regex>, pattern: &str) -> &'static Regex {
    cell.get_or_init(|| Regex::new(pattern).expect("a valid pattern"))
}

/// A token of a test file: plain digits, with a sign.
pub fn is_int(s: &str) -> bool {
    static R: OnceLock<Regex> = OnceLock::new();
    re(&R, r"^-?[0-9]+$").is_match(s)
}

pub fn name_list(raw: &str) -> Vec<String> {
    raw.split_whitespace().map(String::from).collect()
}

/// Where the per-test block starts, if the file repeats one.
pub fn repeat_at(format: &[Field]) -> Option<usize> {
    format.iter().position(|f| f.kind == "repeat")
}

/// `a[i]` and `a[i][j]` both name `a`.
pub fn base_name(raw: &str) -> String {
    static R: OnceLock<Regex> = OnceLock::new();
    re(&R, r"\[[^\]]*\]").replace_all(raw, "").trim().to_string()
}
