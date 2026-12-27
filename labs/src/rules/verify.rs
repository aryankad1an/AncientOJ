//! The format verifier: what is wrong with the declared input format, said as
//! what to do (`frontend/lib/labs/verify.ts`).

use std::collections::HashSet;

use serde::Serialize;

use super::{is_int, name_list, repeat_at};
use crate::model::{Bound, Field};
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
}
