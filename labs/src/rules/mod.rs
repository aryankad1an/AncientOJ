//! The rules a project is checked by, ported from `frontend/lib/labs` and
//! `frontend/lib/projects/rules.ts` with the same messages. The browser runs
//! its copy as the setter types; this one decides what is built and published.

pub mod review;
pub mod validate;
pub mod verify;

use std::collections::HashMap;
use std::sync::OnceLock;

use regex::Regex;

use crate::model::{Bound, Field};

fn re(cell: &'static OnceLock<Regex>, pattern: &str) -> &'static Regex {
    cell.get_or_init(|| Regex::new(pattern).expect("a valid pattern"))
}

/// A token of a test file: plain digits, with a sign.
pub fn is_int(s: &str) -> bool {
    static R: OnceLock<Regex> = OnceLock::new();
    re(&R, r"^-?\d+$").is_match(s)
}

/// The whole number a setter typed, `1e5` and `2E9` included, or None.
pub fn whole(raw: &str) -> Option<i128> {
    static R: OnceLock<Regex> = OnceLock::new();
    let v = raw.trim();
    if !re(&R, r"^-?(?:\d+|\d+(?:\.\d+)?[eE]\+?\d+)$").is_match(v) {
        return None;
    }
    if is_int(v) {
        return v.parse::<i128>().ok();
    }
    let f: f64 = v.parse().ok()?;
    (f.is_finite() && f.fract() == 0.0 && f.abs() < 1e37).then_some(f as i128)
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Range {
    pub lo: i128,
    pub hi: i128,
}

/// Ranges that parsed cleanly, by name; the first of a name wins.
pub fn bound_map(bounds: &[Bound]) -> HashMap<String, Range> {
    let mut map = HashMap::new();
    for b in bounds {
        let name = b.name.trim();
        if let (false, Some(lo), Some(hi)) = (name.is_empty(), whole(&b.lo), whole(&b.hi)) {
            map.entry(name.to_string()).or_insert(Range { lo, hi });
        }
    }
    map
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

/// `stack, Monotonic, stack` → `["stack", "monotonic"]`.
pub fn parse_tags(input: &str) -> Vec<String> {
    let mut out: Vec<String> = Vec::new();
    for t in input.split(',') {
        let t = t.trim().to_lowercase();
        if !t.is_empty() && !out.contains(&t) {
            out.push(t);
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn whole_reads_what_a_statement_writes_and_nothing_fractional() {
        assert_eq!(whole("200000"), Some(200_000));
        assert_eq!(whole(" 2e5 "), Some(200_000));
        assert_eq!(whole("1.5E9"), Some(1_500_000_000));
        assert_eq!(whole("-7"), Some(-7));
        assert_eq!(whole("1.5"), None);
        assert_eq!(whole("2.5e0"), None);
        assert_eq!(whole("n"), None);
    }

    #[test]
    fn tags_are_lowercased_trimmed_and_said_once() {
        assert_eq!(parse_tags("Stack, monotonic,, stack "), ["stack", "monotonic"]);
    }
}
