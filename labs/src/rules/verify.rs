//! The format verifier: what is wrong with the declared input format, said as
//! what to do (`frontend/lib/labs/verify.ts`).

use std::collections::HashSet;

use serde::Serialize;

use super::{is_int, name_list, repeat_at};
use crate::model::Field;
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

pub fn verify_format(format: &[Field]) -> Vec<Issue> {
    let mut out = Vec::new();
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
            } else if defines {
                known.insert(v.to_string());
            } else if !known.contains(v) {
                out.push(issue(&at, format!("{v} is not read before this line — read it on a line above")));
            }
        };

        match f.kind.as_str() {
            "ints" => {
                let names = name_list(&f.names);
                if names.is_empty() {
                    out.push(issue(&at, "name at least one integer on the line"));
                }
                for n in names {
                    if known.contains(&n) && repeat.is_some_and(|r| i < r) {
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
                if f.kind == "string" && !vocab::is_alphabet(&f.alphabet) {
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

    fn f(kind: &str, names: &str, count: &str, of: &str) -> Field {
        Field {
            names: names.into(),
            count: count.into(),
            of: of.into(),
            ..Field::new(kind)
        }
    }

    #[test]
    fn a_length_is_read_before_the_line_that_uses_it() {
        assert!(verify_format(&[f("ints", "n", "", ""), f("array", "", "n", "a[i]")]).is_empty());
        let got = verify_format(&[f("array", "", "n", "a[i]"), f("ints", "n m", "", "")]);
        assert_eq!(got, [issue("line 1", "n is not read before this line — read it on a line above")]);
    }

    #[test]
    fn a_repeated_block_needs_lines_and_only_one_start() {
        let got = verify_format(&[f("ints", "t", "", ""), f("repeat", "", "t", "")]);
        assert_eq!(got[0].text, "the repeated block is empty — add the lines it repeats");
    }
}
