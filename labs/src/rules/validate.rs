//! The input validator: does a test file match the format, the ranges and the
//! sums? (`frontend/lib/labs/validate.ts`). It also keeps what it read, field
//! by field, which is what a typed validator is handed.

use std::collections::HashMap;

use super::{Range, bound_map, is_int, name_list, repeat_at, whole};
use crate::model::{Bound, Field, SumRule};
use crate::vocab;

/// What one format line read, in the shapes a validator's parameters take.
#[derive(Clone, Debug, PartialEq)]
pub enum Read {
    Ints(Vec<i128>),
    Sized(i128, Vec<i128>),
    Array(Vec<i128>),
    Matrix(Vec<Vec<i128>>),
    Text(String),
    Nothing,
}

/// Every line read: the file's head, then each test case's block.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct Parsed {
    pub head: Vec<Read>,
    pub cases: Vec<Vec<Read>>,
}

#[derive(Clone, Debug, PartialEq)]
pub enum Validation {
    Ok { note: String, parsed: Parsed },
    Bad { line: usize, text: String },
}

impl Validation {
    pub fn ok(&self) -> bool {
        matches!(self, Validation::Ok { .. })
    }
    /// `line 3 · …`, as a test's line says it.
    pub fn fault(&self) -> Option<String> {
        match self {
            Validation::Bad { line, text } => Some(format!("line {line} · {text}")),
            _ => None,
        }
    }
}

type Step<T> = Result<T, (usize, String)>;

fn fail<T>(line: usize, text: impl Into<String>) -> Step<T> {
    Err((line, text.into()))
}

fn label(kind: &str) -> &str {
    match kind {
        "ints" => "named integers",
        "array" => "array",
        "sized" => "counted array",
        "matrix" => "matrix",
        "string" => "string",
        "blank" => "blank line",
        k => k,
    }
}

struct Reader<'a> {
    lines: Vec<&'a str>,
    at: usize,
    declared: HashMap<String, Range>,
    header: HashMap<String, i128>,
    values: HashMap<String, i128>,
    totals: HashMap<String, i128>,
}

fn tokens(line: &str) -> Vec<&str> {
    line.split_whitespace().collect()
}

impl Reader<'_> {
    fn resolve(&self, raw: &str) -> Option<i128> {
        let v = raw.trim();
        if is_int(v) {
            return v.parse().ok();
        }
        self.values.get(v).or_else(|| self.header.get(v)).copied()
    }

    fn int(&self, token: &str, line: usize, bound: &str, what: &str) -> Step<i128> {
        if !is_int(token) {
            return fail(line, format!("{what} is not a whole number: “{token}”"));
        }
        let Ok(n) = token.parse::<i128>() else {
            return fail(line, format!("{what} is not a whole number: “{token}”"));
        };
        if i64::try_from(n).is_err() {
            return fail(line, format!("{what} is outside signed 64-bit range"));
        }
        if let Some(b) = self.declared.get(bound) {
            if n < b.lo || n > b.hi {
                return fail(line, format!("{what} is {n}, outside {} ≤ {bound} ≤ {}", b.lo, b.hi));
            }
        }
        Ok(n)
    }

    fn keep(&mut self, name: &str, v: i128) {
        self.values.insert(name.to_string(), v);
        *self.totals.entry(name.to_string()).or_insert(0) += v;
    }

    fn element(&mut self, token: &str, line: usize, name: &str) -> Step<i128> {
        let value = self.int(token, line, name, "an element")?;
        if let Some(total) = self.totals.get_mut(name) {
            *total += value;
        }
        Ok(value)
    }

    fn field(&mut self, f: &Field) -> Step<Read> {
        let no = self.at + 1;
        let line = self.lines.get(self.at).copied();
        if line.is_none() && f.kind != "matrix" {
            return fail(no, format!("the file ends before this {} line", label(&f.kind)));
        }
        let line = line.unwrap_or("");
        match f.kind.as_str() {
            "blank" => {
                if !line.trim().is_empty() {
                    return fail(no, "expected a blank line");
                }
                self.at += 1;
                Ok(Read::Nothing)
            }
            "ints" => {
                let names = name_list(&f.names);
                let toks = tokens(line);
                if toks.len() != names.len() {
                    return fail(no, format!("expected {} integers, found {}", names.len(), toks.len()));
                }
                let mut got = Vec::new();
                for (name, t) in names.iter().zip(toks) {
                    let v = self.int(t, no, name, name)?;
                    self.keep(name, v);
                    got.push(v);
                }
                self.at += 1;
                Ok(Read::Ints(got))
            }
            "sized" => {
                let toks = tokens(line);
                let name = f.count.trim();
                let what = if name.is_empty() { "the count" } else { name };
                let n = self.int(toks.first().copied().unwrap_or(""), no, name, what)?;
                if toks.len() as i128 - 1 != n {
                    return fail(no, format!("the line says {n} values and holds {}", toks.len() - 1));
                }
                let mut vals = Vec::new();
                for t in &toks[1..] {
                    vals.push(self.element(t, no, f.of.trim())?);
                }
                if !name.is_empty() {
                    self.keep(name, n);
                }
                self.at += 1;
                Ok(Read::Sized(n, vals))
            }
            "string" => {
                let token = line.trim();
                let chars = vocab::alphabet(&f.alphabet);
                if token.is_empty() {
                    return fail(no, "expected a string, found a blank line");
                }
                if token.chars().any(char::is_whitespace) {
                    return fail(no, "expected one token, found several");
                }
                if let Some(bad) = token.chars().find(|c| !chars.contains(*c)) {
                    let shown: String = chars.chars().take(12).collect();
                    return fail(no, format!("“{bad}” is outside the alphabet {shown}…"));
                }
                let len = token.chars().count() as i128;
                let want = self.resolve(&f.count);
                let b = self.declared.get(f.count.trim()).copied();
                if let Some(w) = want {
                    if len != w {
                        return fail(no, format!("the string is {len} long, and {} is {w}", f.count));
                    }
                }
                if want.is_none() {
                    if let Some(b) = b {
                        if len < b.lo || len > b.hi {
                            return fail(no, format!("the string is {len} long, outside {}…{}", b.lo, b.hi));
                        }
                        self.keep(f.count.trim(), len);
                    }
                }
                self.at += 1;
                Ok(Read::Text(token.to_string()))
            }
            "array" | "matrix" => {
                let matrix = f.kind == "matrix";
                let rows = if matrix { self.resolve(&f.count) } else { Some(1) };
                let cols = if matrix { self.resolve(&f.cols) } else { self.resolve(&f.count) };
                let Some(rows) = rows else {
                    return fail(no, format!("{} has not been read yet", f.count));
                };
                let Some(cols) = cols else {
                    let n = if matrix { &f.cols } else { &f.count };
                    return fail(no, format!("{n} has not been read yet"));
                };
                if rows < 0 || cols < 0 {
                    return fail(no, "a dimension cannot be negative");
                }
                let mut grid = Vec::new();
                for r in 0..rows {
                    let no = self.at + 1;
                    let Some(row) = self.lines.get(self.at).copied() else {
                        return fail(no, format!("the file ends after {r} of {rows} lines"));
                    };
                    let toks = tokens(row);
                    if toks.len() as i128 != cols {
                        return fail(no, format!("expected {cols} integers, found {}", toks.len()));
                    }
                    let mut vals = Vec::new();
                    for t in toks {
                        vals.push(self.element(t, no, f.of.trim())?);
                    }
                    grid.push(vals);
                    self.at += 1;
                }
                Ok(if matrix {
                    Read::Matrix(grid)
                } else {
                    Read::Array(grid.pop().unwrap_or_default())
                })
            }
            _ => fail(no, "unknown input field"),
        }
    }
}

/// The first fault in a file, with its line; or what was read.
pub fn validate(input: &str, format: &[Field], bounds: &[Bound], sums: &[SumRule]) -> Validation {
    if format.is_empty() {
        return Validation::Ok {
            note: "no input format declared — nothing to check this against".into(),
            parsed: Parsed::default(),
        };
    }
    let text = input.replace("\r\n", "\n");
    let text = text.strip_suffix('\n').unwrap_or(&text);
    let mut r = Reader {
        lines: text.split('\n').collect(),
        at: 0,
        declared: bound_map(bounds),
        header: HashMap::new(),
        values: HashMap::new(),
        totals: sums.iter().map(|s| (s.over.trim().to_string(), 0)).collect(),
    };
    match run(&mut r, format, sums) {
        Ok((note, parsed)) => Validation::Ok { note, parsed },
        Err((line, text)) => Validation::Bad { line, text },
    }
}

fn run(r: &mut Reader, format: &[Field], sums: &[SumRule]) -> Step<(String, Parsed)> {
    let start = repeat_at(format);
    let (prefix, block) = match start {
        Some(s) => (&format[..s], &format[s + 1..]),
        None => (format, &format[..0]),
    };
    let mut parsed = Parsed::default();
    for f in prefix {
        parsed.head.push(r.field(f)?);
    }
    let mut cases = 1;
    if let Some(s) = start {
        let Some(t) = r.resolve(&format[s].count) else {
            return fail(r.at + 1, format!("{} has not been read yet", format[s].count));
        };
        if t < 0 {
            return fail(r.at + 1, "the number of cases cannot be negative");
        }
        cases = t;
        r.header = std::mem::take(&mut r.values);
        for _ in 0..t {
            r.values.clear();
            let before = r.at;
            let mut case = Vec::new();
            for f in block {
                case.push(r.field(f)?);
            }
            if before == r.at {
                return fail(r.at + 1, "a repeated block must read at least one line");
            }
            parsed.cases.push(case);
        }
    }
    if r.lines[r.at.min(r.lines.len())..].iter().any(|l| !l.trim().is_empty()) {
        return fail(r.at + 1, "there is content after the last line of the format");
    }
    for s in sums {
        let over = s.over.trim();
        let Some(limit) = whole(&s.limit) else { continue };
        if over.is_empty() {
            continue;
        }
        let total = r.totals.get(over).copied().unwrap_or(0);
        if total > limit {
            return fail(
                r.at,
                format!(
                    "the {over} of every test case adds up to {total}, over the limit of {}",
                    s.limit
                ),
            );
        }
    }
    let at = r.at;
    let note = match start {
        None => format!("{at} line{}", if at == 1 { "" } else { "s" }),
        Some(_) => format!(
            "{cases} test case{} over {at} lines",
            if cases == 1 { "" } else { "s" }
        ),
    };
    Ok((note, parsed))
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

    fn bounds() -> Vec<Bound> {
        vec![b("t", "1", "3"), b("n", "1", "5"), b("a[i]", "1", "9")]
    }

    fn cases() -> Vec<Field> {
        vec![
            f("ints", "t", "", ""),
            f("repeat", "", "t", ""),
            f("ints", "n", "", ""),
            f("array", "", "n", "a[i]"),
        ]
    }

    #[test]
    fn a_valid_multi_case_file_keeps_what_each_case_read() {
        let got = validate("2\n2\n1 9\n1\n5\n", &cases(), &bounds(), &[]);
        let Validation::Ok { note, parsed } = got else { panic!("{got:?}") };
        assert_eq!(note, "2 test cases over 5 lines");
        assert_eq!(parsed.head, [Read::Ints(vec![2])]);
        assert_eq!(
            parsed.cases,
            [
                vec![Read::Ints(vec![2]), Read::Array(vec![1, 9])],
                vec![Read::Ints(vec![1]), Read::Array(vec![5])]
            ]
        );
    }

    #[test]
    fn the_first_fault_is_reported_with_its_line() {
        let fault = |input: &str| validate(input, &cases(), &bounds(), &[]).fault();
        assert_eq!(fault("1\n2\n1 10"), Some("line 3 · an element is 10, outside 1 ≤ a[i] ≤ 9".into()));
        assert_eq!(fault("1\n2\n1"), Some("line 3 · expected 2 integers, found 1".into()));
        assert_eq!(fault("1\nx"), Some("line 2 · n is not a whole number: “x”".into()));
        assert_eq!(fault("1\n1\n1\n7"), Some("line 4 · there is content after the last line of the format".into()));
        assert_eq!(fault("2\n1\n1"), Some("line 4 · the file ends before this named integers line".into()));
    }

    #[test]
    fn a_sum_over_every_case_is_held_to_its_limit() {
        let sums = [SumRule { over: "n".into(), limit: "3".into(), ..SumRule::default() }];
        let got = validate("2\n2\n1 1\n2\n1 1", &cases(), &bounds(), &sums);
        assert_eq!(
            got.fault(),
            Some("line 5 · the n of every test case adds up to 4, over the limit of 3".into())
        );
    }

    #[test]
    fn strings_are_held_to_their_alphabet_and_length() {
        let format = [f("ints", "n", "", ""), f("string", "", "n", "s")];
        let bounds = [b("n", "1", "5")];
        assert!(validate("3\nabc", &format, &bounds, &[]).ok());
        assert_eq!(
            validate("3\nab", &format, &bounds, &[]).fault(),
            Some("line 2 · the string is 2 long, and n is 3".into())
        );
        assert_eq!(
            validate("2\naB", &format, &bounds, &[]).fault(),
            Some("line 2 · “B” is outside the alphabet abcdefghijkl…".into())
        );
    }

    #[test]
    fn repeat_lengths_are_scoped_and_summed_per_case() {
        let format = [f("ints", "t", "", ""), f("repeat", "", "t", ""), f("string", "", "n", "")];
        let sums = [SumRule { over: "n".into(), limit: "4".into(), ..SumRule::default() }];
        assert!(validate("2\na\nabc", &format, &bounds(), &sums).ok());
        assert!(!validate("2\nabc\nabc", &format, &bounds(), &sums).ok());
        let sums = [SumRule { over: "a[i]".into(), limit: "9".into(), ..SumRule::default() }];
        assert!(!validate("1\n2\n4 6", &cases(), &bounds(), &sums).ok());
    }

    #[test]
    fn invalid_counts_and_non_consuming_repeats_stop_immediately() {
        let mut format = cases()[..2].to_vec();
        assert!(!validate("9223372036854775807", &format, &[], &[]).ok());
        format.push(Field { cols: "1".into(), ..f("matrix", "", "0", "a[i]") });
        assert!(!validate("9223372036854775807", &format, &[], &[]).ok());
        assert!(!validate("-1", &format, &[], &[]).ok());
        format[2].count = "-1".into();
        assert!(!validate("1", &format, &[], &[]).ok());
        assert!(validate("1\n\n", &[f("ints", "n", "", ""), Field::new("blank")], &[], &[]).ok());
    }

    #[test]
    fn no_format_validates_everything_and_says_so() {
        assert!(validate("anything", &[], &[], &[]).ok());
    }
}
