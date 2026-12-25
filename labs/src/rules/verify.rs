//! The verifiers: what is wrong with the ranges, the format, the sums and the
//! facts, said as what to do (`frontend/lib/labs/verify.ts`).

use std::collections::{HashMap, HashSet};
use std::sync::OnceLock;

use regex::Regex;
use serde::Serialize;

use super::{is_int, name_list, repeat_at, whole};
use crate::model::{Bound, Fact, Field, SumRule};
use crate::vocab;

#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct Issue {
    #[serde(rename = "where")]
    pub at: String,
    pub text: String,
}

pub fn issue(at: impl Into<String>, text: impl Into<String>) -> Issue {
    Issue {
        at: at.into(),
        text: text.into(),
    }
}

fn name_ok(name: &str) -> bool {
    static R: OnceLock<Regex> = OnceLock::new();
    R.get_or_init(|| {
        Regex::new(r"^[A-Za-z][A-Za-z0-9_]{0,15}(\[[A-Za-z][A-Za-z0-9_]{0,7}\]){0,2}$").unwrap()
    })
    .is_match(name)
}

pub fn verify_bounds(bounds: &[Bound]) -> Vec<Issue> {
    let mut out = Vec::new();
    let mut seen: HashMap<String, usize> = HashMap::new();
    for (i, b) in bounds.iter().enumerate() {
        let name = b.name.trim();
        let at = if name.is_empty() {
            format!("range {}", i + 1)
        } else {
            name.to_string()
        };
        if name.is_empty() {
            out.push(issue(&at, "give the quantity a name"));
        } else if !name_ok(name) {
            out.push(issue(&at, "a letter, then letters, digits or _ — with [i] for an element"));
        } else if let Some(first) = seen.get(name) {
            out.push(issue(&at, format!("already declared as range {}", first + 1)));
        } else {
            seen.insert(name.to_string(), i);
        }

        if b.lo.trim().is_empty() {
            out.push(issue(&at, "type a lower bound"));
        } else if whole(&b.lo).is_none() {
            out.push(issue(&at, "the lower bound is not a whole number"));
        }
        if b.hi.trim().is_empty() {
            out.push(issue(&at, "type an upper bound"));
        } else if whole(&b.hi).is_none() {
            out.push(issue(&at, "the upper bound is not a whole number"));
        }
        if let (Some(lo), Some(hi)) = (whole(&b.lo), whole(&b.hi)) {
            if lo > hi {
                out.push(issue(&at, "the lower bound is above the upper one"));
            }
            if i64::try_from(lo).is_err() || i64::try_from(hi).is_err() {
                out.push(issue(&at, "outside signed 64-bit range"));
            }
        }
    }
    out
}

#[allow(dead_code)] // input validation is off for now: see `check` in build.rs
pub fn verify_format(format: &[Field], bounds: &[Bound]) -> Vec<Issue> {
    let mut out = Vec::new();
    let declared: HashSet<String> = bounds
        .iter()
        .map(|b| b.name.trim().to_string())
        .filter(|n| !n.is_empty())
        .collect();
    let mut known: HashSet<String> = HashSet::new();
    let repeat = repeat_at(format);

    let repeats = format.iter().filter(|f| f.kind == "repeat").count();
    if repeats > 1 {
        out.push(issue("format", "only one line may start the repeated block"));
    }
    if repeats == 1 && repeat == Some(format.len() - 1) {
        out.push(issue("format", "the repeated block is empty — add the lines it repeats"));
    }

    for (i, f) in format.iter().enumerate() {
        let at = format!("line {}", i + 1);
        let needs = |raw: &str, what: &str, defines: bool, known: &mut HashSet<String>, out: &mut Vec<Issue>| {
            let v = raw.trim();
            if v.is_empty() {
                out.push(issue(&at, format!("say which quantity gives the {what}")));
            } else if is_int(v) {
            } else if !declared.contains(v) {
                out.push(issue(&at, format!("{v} is not declared in the constraints")));
            } else if defines {
                known.insert(v.to_string());
            } else if !known.contains(v) {
                out.push(issue(&at, format!("{v} is read after it is used — move that line up")));
            }
        };

        match f.kind.as_str() {
            "ints" => {
                let names = name_list(&f.names);
                if names.is_empty() {
                    out.push(issue(&at, "name at least one integer on the line"));
                }
                for n in names {
                    if !declared.contains(&n) {
                        out.push(issue(&at, format!("{n} is not declared in the constraints")));
                    } else if known.contains(&n) && repeat.is_some_and(|r| i < r) {
                        out.push(issue(&at, format!("{n} is read twice")));
                    } else {
                        known.insert(n);
                    }
                }
            }
            "repeat" => needs(&f.count, "number of test cases", false, &mut known, &mut out),
            "array" | "matrix" | "string" | "sized" => {
                let what = if f.kind == "matrix" { "number of rows" } else { "length" };
                let defines = f.kind == "string" || f.kind == "sized";
                needs(&f.count, what, defines, &mut known, &mut out);
                if f.kind == "matrix" {
                    needs(&f.cols, "width", false, &mut known, &mut out);
                }
                if f.kind != "string" {
                    let of = f.of.trim();
                    if of.is_empty() {
                        out.push(issue(&at, "say which range the elements obey"));
                    } else if !declared.contains(of) {
                        out.push(issue(&at, format!("{of} is not declared in the constraints")));
                    }
                } else if !vocab::is_alphabet(&f.alphabet) {
                    out.push(issue(&at, "choose an alphabet"));
                }
            }
            _ => {}
        }
    }
    out
}

pub fn verify_sums(sums: &[SumRule], bounds: &[Bound]) -> Vec<Issue> {
    let declared: HashSet<&str> = bounds
        .iter()
        .map(|b| b.name.trim())
        .filter(|n| !n.is_empty())
        .collect();
    let mut out = Vec::new();
    for (i, s) in sums.iter().enumerate() {
        let over = s.over.trim();
        let at = if over.is_empty() {
            format!("sum {}", i + 1)
        } else {
            format!("sum of {over}")
        };
        if over.is_empty() {
            out.push(issue(&at, "say which quantity is being summed"));
        } else if !declared.contains(over) {
            out.push(issue(&at, format!("{over} is not declared as a range")));
        }
        if s.limit.trim().is_empty() {
            out.push(issue(&at, "type the limit the sum may not exceed"));
        } else if whole(&s.limit).is_none() {
            out.push(issue(&at, "the limit is not a whole number"));
        }
    }
    out
}

pub fn verify_facts(facts: &[Fact]) -> Vec<Issue> {
    facts
        .iter()
        .enumerate()
        .filter(|(_, f)| f.text.trim().is_empty())
        .map(|(i, _)| issue(format!("fact {}", i + 1), "write it out, or remove the row"))
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn b(name: &str, lo: &str, hi: &str) -> Bound {
        Bound {
            name: name.into(),
            lo: lo.into(),
            hi: hi.into(),
            ..Bound::default()
        }
    }

    fn f(kind: &str, names: &str, count: &str, of: &str) -> Field {
        Field {
            names: names.into(),
            count: count.into(),
            of: of.into(),
            ..Field::new(kind)
        }
    }

    #[test]
    fn bounds_report_names_order_duplicates_and_overflow() {
        let got = verify_bounds(&[
            b("n", "5", "1"),
            b("n", "1", "2"),
            b("", "x", ""),
            b("a[i]", "1", "1e19"),
        ]);
        let texts: Vec<_> = got.iter().map(|i| (i.at.as_str(), i.text.as_str())).collect();
        assert_eq!(
            texts,
            [
                ("n", "the lower bound is above the upper one"),
                ("n", "already declared as range 1"),
                ("range 3", "give the quantity a name"),
                ("range 3", "the lower bound is not a whole number"),
                ("range 3", "type an upper bound"),
                ("a[i]", "outside signed 64-bit range"),
            ]
        );
    }

    #[test]
    fn format_needs_declared_quantities_read_before_they_are_used() {
        let bounds = [b("n", "1", "10"), b("a[i]", "1", "9")];
        assert!(verify_format(&[f("ints", "n", "", ""), f("array", "", "n", "a[i]")], &bounds).is_empty());
        let got = verify_format(&[f("array", "", "n", "a[i]"), f("ints", "n m", "", "")], &bounds);
        assert_eq!(got[0].text, "n is read after it is used — move that line up");
        assert_eq!(got[1].text, "m is not declared in the constraints");
    }

    #[test]
    fn a_repeated_block_needs_lines_and_only_one_start() {
        let bounds = [b("t", "1", "10")];
        let got = verify_format(&[f("ints", "t", "", ""), f("repeat", "", "t", "")], &bounds);
        assert_eq!(got[0].text, "the repeated block is empty — add the lines it repeats");
    }

    #[test]
    fn sums_and_facts_say_what_is_missing() {
        let got = verify_sums(
            &[SumRule { over: "m".into(), limit: "2e5".into(), ..SumRule::default() }],
            &[b("n", "1", "2")],
        );
        assert_eq!(got[0].text, "m is not declared as a range");
        // the one to fix is named by its own row, whatever stands before it
        let said = |text: &str| Fact { text: text.into(), ..Fact::default() };
        let got = verify_facts(&[said("a is a permutation"), said(" ")]);
        assert_eq!((got.len(), got[0].at.as_str()), (1, "fact 2"));
    }
}
