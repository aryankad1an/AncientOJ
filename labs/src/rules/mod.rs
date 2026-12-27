//! The rules a project is checked by, ported from `frontend/lib/labs` and
//! `frontend/lib/projects/rules.ts` with the same messages. The browser runs
//! its copy as the setter types; this one decides what is built and published.

pub mod review;
#[allow(dead_code)] // input validation is off for now: see `check` in build.rs
pub mod validate;
#[allow(dead_code)] // input validation is off for now: see `check` in build.rs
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
    re(&R, r"^-?[0-9]+$").is_match(s)
}

/// The whole number a setter typed, `1e5` and `2E9` included, or None.
#[allow(dead_code)] // input validation is off for now: see `check` in build.rs
pub fn whole(raw: &str) -> Option<i128> {
    static R: OnceLock<Regex> = OnceLock::new();
    let v = raw.trim();
    if !re(&R, r"^-?(?:[0-9]+|[0-9]+(?:\.[0-9]+)?[eE]\+?[0-9]+)$").is_match(v) {
        return None;
    }
    if is_int(v) {
        return v.parse::<i128>().ok();
    }
    // Decimal shifts must stay exact even at the signed 64-bit boundary.
    let (mantissa, exponent) = v.split_once(['e', 'E'])?;
    let (integer, fraction) = mantissa.split_once('.').unwrap_or((mantissa, ""));
    let shift = exponent.parse::<usize>().ok()?;
    let keep = shift.min(fraction.len());
    if !fraction[keep..].bytes().all(|c| c == b'0') {
        return None;
    }
    let value = format!("{integer}{}", &fraction[..keep]).parse::<i128>().ok()?;
    if value == 0 { return Some(0); }
    value.checked_mul(10_i128.checked_pow((shift - keep).try_into().ok()?)?)
}

#[derive(Clone, Copy, Debug, PartialEq)]
#[allow(dead_code)] // input validation is off for now: see `check` in build.rs
pub struct Range {
    pub lo: i128,
    pub hi: i128,
}

/// Ranges that parsed cleanly, by name; the first of a name wins.
#[allow(dead_code)] // input validation is off for now: see `check` in build.rs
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
        assert_eq!(whole("9.223372036854775807e18"), Some(i64::MAX as i128));
        assert_eq!(whole("1.0000000000000000001e18"), None);
        assert_eq!(whole("1e999999999"), None);
    }
}
