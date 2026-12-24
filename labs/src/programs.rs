//! The setter writes a function: `generate`, `valid` (or `validCase`) or
//! `check`. The judge runs whole programs. These are the programs around
//! those functions, one per kind and language. The reference solution is a
//! whole program already and runs as written.
//!
//! - A generator reads a seed from stdin and prints one test file.
//! - An untyped validator reads the test file as lines; exit 0 is valid, 1 is
//!   not.
//! - A typed validator reads `K`, then each call's parameters (see `stream`),
//!   and exits 1 at the first call that says no.
//! - A checker has the submission's output on stdin, and is handed
//!   `input.txt`, or `input.txt` and `answer.txt`, as streams; exit 0 accepts,
//!   1 rejects. One written before that is handed all three files as lines.
//!
//! Anything else, including an exception the setter's code throws, is an exit
//! that is neither 0 nor 1, which the caller reports as the program failing.

use std::collections::HashSet;

use crate::model::Field;
use crate::rules::validate::{Parsed, Read};
use crate::rules::{base_name, name_list, repeat_at};

/// The shape a validator's parameter takes, as `lib/labs/programs.ts` writes it.
#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Of {
    Int,
    Ints,
    Grid,
    Text,
}

#[derive(Clone, Debug, PartialEq)]
pub struct Param {
    pub name: String,
    pub of: Of,
}

fn var_name(raw: &str, fallback: &str) -> String {
    let base: String = base_name(raw)
        .chars()
        .filter(|c| c.is_ascii_alphanumeric() || *c == '_')
        .collect();
    match base.chars().next() {
        Some(c) if c.is_ascii_alphabetic() || c == '_' => base,
        _ => fallback.to_string(),
    }
}

/// What one format line hands a validator, with no dedup yet.
fn field_params(f: &Field) -> Vec<Param> {
    let p = |name: String, of| Param { name, of };
    match f.kind.as_str() {
        "ints" => name_list(&f.names)
            .iter()
            .map(|n| p(var_name(n, "x"), Of::Int))
            .collect(),
        "array" => vec![p(var_name(&f.of, "a"), Of::Ints)],
        "sized" => {
            let mut out = Vec::new();
            if !base_name(&f.count).is_empty() {
                out.push(p(var_name(&f.count, "k"), Of::Int));
            }
            out.push(p(var_name(&f.of, "a"), Of::Ints));
            out
        }
        "matrix" => vec![p(var_name(&f.of, "a"), Of::Grid)],
        "string" => vec![p(var_name(&f.of, "s"), Of::Text)],
        _ => vec![],
    }
}

/// The lines a validator is handed: the repeated block of a multi-case file,
/// or the whole format.
fn handed(format: &[Field]) -> (&[Field], bool) {
    match repeat_at(format) {
        Some(s) => (&format[s + 1..], true),
        None => (format, false),
    }
}

/// A validator's parameters, and whether it runs once per test case. A name
/// said twice is handed once, the first time.
pub fn params(format: &[Field]) -> (Vec<Param>, bool) {
    let (lines, per_case) = handed(format);
    let mut seen = HashSet::new();
    let params = lines
        .iter()
        .flat_map(field_params)
        .filter(|p| seen.insert(p.name.clone()))
        .collect();
    (params, per_case)
}

/// What a typed validator reads on stdin: the number of calls, then each
/// call's parameters in order. An int is one token; ints are a length then
/// the values; a grid is rows, cols, then the values; text is its length then
/// itself, when it has one.
#[allow(dead_code)] // input validation is off for now: see `check` in build.rs
pub fn stream(parsed: &Parsed, format: &[Field]) -> String {
    let (lines, per_case) = handed(format);
    let calls: Vec<&Vec<Read>> = if per_case {
        parsed.cases.iter().collect()
    } else {
        vec![&parsed.head]
    };
    let mut out = format!("{}\n", calls.len());
    let join = |v: &[i128]| v.iter().map(i128::to_string).collect::<Vec<_>>().join(" ");
    for reads in calls {
        let mut seen = HashSet::new();
        for (f, read) in lines.iter().zip(reads) {
            // each parameter of the line, with the value it reads
            let mut values: Vec<String> = match read {
                Read::Ints(v) => v.iter().map(i128::to_string).collect(),
                Read::Array(v) => vec![format!("{} {}", v.len(), join(v))],
                Read::Sized(k, v) => {
                    let mut out = Vec::new();
                    if !base_name(&f.count).is_empty() {
                        out.push(k.to_string());
                    }
                    out.push(format!("{} {}", v.len(), join(v)));
                    out
                }
                Read::Matrix(rows) => {
                    let cols = rows.first().map_or(0, Vec::len);
                    let cells: Vec<i128> = rows.iter().flatten().copied().collect();
                    vec![format!("{} {}\n{}", rows.len(), cols, join(&cells))]
                }
                Read::Text(s) if s.is_empty() => vec!["0".into()],
                Read::Text(s) => vec![format!("{} {s}", s.len())],
                Read::Nothing => vec![],
            };
            for (p, v) in field_params(f).iter().zip(values.drain(..)) {
                if seen.insert(p.name.clone()) {
                    out.push_str(v.trim_end());
                    out.push('\n');
                }
            }
        }
    }
    out
}

/// FNV-1a of a test's id: the seed its script is run with, so a test prints
/// the same file at every build.
pub fn seed(test_id: &str) -> u64 {
    test_id.bytes().fold(0xcbf2_9ce4_8422_2325, |h, b| {
        (h ^ u64::from(b)).wrapping_mul(0x0100_0000_01b3)
    })
}

/// The whole program for a kind, in a language, around the setter's code.
/// `format` decides whether a validator is typed.
pub fn wrap(kind: &str, lang: &str, code: &str, format: &[Field]) -> String {
    let (ps, per_case) = params(format);
    let typed = kind == "validator" && !ps.is_empty();
    let name = if per_case { "validCase" } else { "valid" };
    match (kind, lang) {
        ("solution", _) => code.to_string(),
        (_, "python3") => python(kind, code, typed.then_some((&ps[..], name))),
        (_, "java17") => java(kind, code, typed.then_some((&ps[..], name))),
        (_, "rust") => rust(kind, code, typed.then_some((&ps[..], name))),
        _ => cpp(kind, code, typed.then_some((&ps[..], name))),
    }
}

/// The program around a setter's checker, by what it says it reads: see
/// `Checker::reads`.
pub fn wrap_checker(reads: &str, lang: &str, code: &str) -> String {
    let kind = match reads {
        "output" => "checker output",
        "answer" => "checker answer",
        _ => "checker",
    };
    wrap(kind, lang, code, &[])
}

type Typed<'a> = Option<(&'a [Param], &'a str)>;

/* -------------------------------------------------------------------- C++ */

const CPP_HEAD: &str = r#"#include <bits/stdc++.h>
using namespace std;

struct Rng {
    unsigned long long s;
    explicit Rng(unsigned long long seed) : s(seed) {}
    unsigned long long raw() {
        unsigned long long z = (s += 0x9E3779B97F4A7C15ULL);
        z = (z ^ (z >> 30)) * 0xBF58476D1CE4E5B9ULL;
        z = (z ^ (z >> 27)) * 0x94D049BB133111EBULL;
        return z ^ (z >> 31);
    }
    long long next(long long lo, long long hi) {
        unsigned long long span = (unsigned long long)(hi - lo) + 1ULL;
        return span == 0 ? (long long)raw() : lo + (long long)(raw() % span);
    }
    long long next(long long n) { return next(0, n - 1); }
    template <class T> const T& pick(const vector<T>& v) { return v[next((long long)v.size())]; }
    template <class T> void shuffle(vector<T>& v) {
        for (size_t i = v.size(); i > 1; i--) swap(v[i - 1], v[next((long long)i)]);
    }
    vector<int> perm(int n) {
        vector<int> p(n);
        iota(p.begin(), p.end(), 1);
        shuffle(p);
        return p;
    }
    string word(int n, const string& alphabet) {
        string w(n, ' ');
        for (auto& c : w) c = alphabet[next((long long)alphabet.size())];
        return w;
    }
};

static vector<string> aoj_split(istream& in, bool trim) {
    vector<string> v;
    string l;
    while (getline(in, l)) {
        if (!l.empty() && l.back() == '\r') l.pop_back();
        if (trim) while (!l.empty() && (l.back() == ' ' || l.back() == '\t')) l.pop_back();
        v.push_back(l);
    }
    while (!v.empty() && v.back().empty()) v.pop_back();
    return v;
}
static vector<string> aoj_file(const char* path) {
    ifstream f(path);
    return aoj_split(f, true);
}
static long long aoj_int() { long long x = 0; cin >> x; return x; }
static vector<long long> aoj_ints() {
    size_t n = 0; cin >> n;
    vector<long long> v(n);
    for (auto& x : v) cin >> x;
    return v;
}
static vector<vector<long long>> aoj_grid() {
    size_t r = 0, c = 0; cin >> r >> c;
    vector<vector<long long>> g(r, vector<long long>(c));
    for (auto& row : g) for (auto& x : row) cin >> x;
    return g;
}
static string aoj_text() { size_t n = 0; cin >> n; string s; if (n) cin >> s; return s; }

"#;

fn cpp(kind: &str, code: &str, typed: Typed) -> String {
    let main = match kind {
        "generator" => "int main() {\n    unsigned long long seed;\n    if (!(cin >> seed)) return 2;\n    Rng rnd(seed);\n    generate(rnd);\n    fflush(stdout);\n    return 0;\n}\n".to_string(),
        "checker" => "int main() {\n    auto in = aoj_file(\"input.txt\"), ans = aoj_file(\"answer.txt\"), out = aoj_file(\"output.txt\");\n    return check(in, ans, out) ? 0 : 1;\n}\n".to_string(),
        "checker output" => "int main() {\n    ifstream inp(\"input.txt\");\n    return check(inp) ? 0 : 1;\n}\n".to_string(),
        "checker answer" => "int main() {\n    ifstream inp(\"input.txt\"), ans(\"answer.txt\");\n    return check(inp, ans) ? 0 : 1;\n}\n".to_string(),
        _ => match typed {
            None => "int main() {\n    return valid(aoj_split(cin, false)) ? 0 : 1;\n}\n".to_string(),
            Some((ps, name)) => {
                let mut body = String::from("int main() {\n    long long K = 0;\n    cin >> K;\n    for (long long k = 0; k < K; k++) {\n");
                for (i, p) in ps.iter().enumerate() {
                    let read = match p.of {
                        Of::Int => "aoj_int",
                        Of::Ints => "aoj_ints",
                        Of::Grid => "aoj_grid",
                        Of::Text => "aoj_text",
                    };
                    body += &format!("        auto p{i} = {read}();\n");
                }
                let args = (0..ps.len()).map(|i| format!("p{i}")).collect::<Vec<_>>().join(", ");
                body += &format!("        if (!{name}({args})) return 1;\n    }}\n    return 0;\n}}\n");
                body
            }
        },
    };
    format!("{CPP_HEAD}{code}\n\n{main}")
}

/* ----------------------------------------------------------------- Python */

const PY_HEAD: &str = r#"import sys
import random
import traceback


class Rng(random.Random):
    def perm(self, n):
        p = list(range(1, n + 1))
        self.shuffle(p)
        return p

    def word(self, n, alphabet):
        return "".join(self.choice(alphabet) for _ in range(n))


def _aoj_split(text, trim):
    lines = [l[:-1] if l.endswith("\r") else l for l in text.split("\n")]
    if trim:
        lines = [l.rstrip(" \t") for l in lines]
    while lines and lines[-1] == "":
        lines.pop()
    return lines


def _aoj_file(path):
    with open(path, encoding="utf-8", errors="replace") as f:
        return _aoj_split(f.read(), True)


def _aoj_open(path):
    return open(path, encoding="utf-8", errors="replace")


def _aoj_verdict(call):
    # what a submission prints may be any bytes, and must not stop the checker
    sys.stdin.reconfigure(encoding="utf-8", errors="replace")
    try:
        ok = call()
    except BaseException:
        traceback.print_exc()
        sys.exit(3)
    sys.exit(0 if ok else 1)

"#;

fn python(kind: &str, code: &str, typed: Typed) -> String {
    let main = match kind {
        "generator" => "\n\n_aoj_seed = int(sys.stdin.read().split()[0])\ngenerate(Rng(_aoj_seed))\nsys.stdout.flush()\n".to_string(),
        "checker" => "\n\n_aoj_verdict(lambda: check(_aoj_file(\"input.txt\"), _aoj_file(\"answer.txt\"), _aoj_file(\"output.txt\")))\n".to_string(),
        "checker output" => "\n\n_aoj_verdict(lambda: check(_aoj_open(\"input.txt\")))\n".to_string(),
        "checker answer" => "\n\n_aoj_verdict(lambda: check(_aoj_open(\"input.txt\"), _aoj_open(\"answer.txt\")))\n".to_string(),
        _ => match typed {
            None => "\n\n_aoj_verdict(lambda: valid(_aoj_split(sys.stdin.read(), False)))\n".to_string(),
            Some((ps, name)) => {
                let mut s = String::from(
                    "\n\n_aoj_it = iter(sys.stdin.read().split())\n\n\ndef _aoj_int():\n    return int(next(_aoj_it))\n\n\ndef _aoj_ints():\n    return [_aoj_int() for _ in range(_aoj_int())]\n\n\ndef _aoj_grid():\n    r, c = _aoj_int(), _aoj_int()\n    return [[_aoj_int() for _ in range(c)] for _ in range(r)]\n\n\ndef _aoj_text():\n    return next(_aoj_it) if _aoj_int() else \"\"\n\n\ndef _aoj_all():\n    for _ in range(_aoj_int()):\n",
                );
                let args = ps
                    .iter()
                    .map(|p| match p.of {
                        Of::Int => "_aoj_int()",
                        Of::Ints => "_aoj_ints()",
                        Of::Grid => "_aoj_grid()",
                        Of::Text => "_aoj_text()",
                    })
                    .collect::<Vec<_>>()
                    .join(", ");
                // arguments are evaluated left to right, which is the order they were written
                s += &format!("        if not {name}({args}):\n            return False\n    return True\n\n\n_aoj_verdict(_aoj_all)\n");
                s
            }
        },
    };
    format!("{PY_HEAD}\n{code}{main}")
}

/* ------------------------------------------------------------------- Java */

const JAVA_HEAD: &str = r#"import java.util.*;
import java.io.*;
import java.nio.file.*;
import java.nio.charset.StandardCharsets;

public class Main {
    static class Rng {
        long s;
        Rng(long seed) { s = seed; }
        long raw() {
            long z = (s += 0x9E3779B97F4A7C15L);
            z = (z ^ (z >>> 30)) * 0xBF58476D1CE4E5B9L;
            z = (z ^ (z >>> 27)) * 0x94D049BB133111EBL;
            return z ^ (z >>> 31);
        }
        long next(long lo, long hi) {
            long span = hi - lo + 1;
            return span == 0 ? raw() : lo + Long.remainderUnsigned(raw(), span);
        }
        int next(int lo, int hi) { return (int) next((long) lo, (long) hi); }
        int next(int n) { return next(0, n - 1); }
        <T> T pick(List<T> v) { return v.get(next(v.size())); }
        <T> void shuffle(List<T> v) { for (int i = v.size(); i > 1; i--) Collections.swap(v, i - 1, next(i)); }
        void shuffle(int[] v) {
            for (int i = v.length; i > 1; i--) { int j = next(i); int t = v[i - 1]; v[i - 1] = v[j]; v[j] = t; }
        }
        int[] perm(int n) {
            int[] p = new int[n];
            for (int i = 0; i < n; i++) p[i] = i + 1;
            shuffle(p);
            return p;
        }
        String word(int n, String alphabet) {
            StringBuilder w = new StringBuilder(n);
            for (int i = 0; i < n; i++) w.append(alphabet.charAt(next(alphabet.length())));
            return w.toString();
        }
    }

    static List<String> aojSplit(String text, boolean trim) {
        List<String> v = new ArrayList<>(Arrays.asList(text.split("\n", -1)));
        for (int i = 0; i < v.size(); i++) {
            String l = v.get(i);
            if (l.endsWith("\r")) l = l.substring(0, l.length() - 1);
            if (trim) l = l.replaceAll("[ \t]+$", "");
            v.set(i, l);
        }
        while (!v.isEmpty() && v.get(v.size() - 1).isEmpty()) v.remove(v.size() - 1);
        return v;
    }
    static List<String> aojFile(String path) throws IOException {
        return aojSplit(new String(Files.readAllBytes(Paths.get(path)), StandardCharsets.UTF_8), true);
    }
    static Scanner aojOpen(String path) throws IOException {
        return new Scanner(new BufferedInputStream(new FileInputStream(path)), "UTF-8");
    }
    static String aojStdin() throws IOException {
        return new String(System.in.readAllBytes(), StandardCharsets.UTF_8);
    }
    static StringTokenizer aojTok;
    static long aojInt() { return Long.parseLong(aojTok.nextToken()); }
    static long[] aojInts() { long[] v = new long[(int) aojInt()]; for (int i = 0; i < v.length; i++) v[i] = aojInt(); return v; }
    static long[][] aojGrid() {
        int r = (int) aojInt(), c = (int) aojInt();
        long[][] g = new long[r][c];
        for (long[] row : g) for (int j = 0; j < c; j++) row[j] = aojInt();
        return g;
    }
    static String aojText() { return aojInt() == 0 ? "" : aojTok.nextToken(); }
    interface AojCall { boolean run() throws Exception; }
    static void aojVerdict(AojCall call) {
        boolean ok;
        try { ok = call.run(); } catch (Throwable t) { t.printStackTrace(); System.exit(3); return; }
        System.exit(ok ? 0 : 1);
    }

"#;

fn java(kind: &str, code: &str, typed: Typed) -> String {
    let main = match kind {
        "generator" => "    public static void main(String[] args) throws Exception {\n        long seed = Long.parseUnsignedLong(aojStdin().trim().split(\"\\\\s+\")[0]);\n        new Main().generate(new Rng(seed));\n        System.out.flush();\n    }\n".to_string(),
        "checker" => "    public static void main(String[] args) {\n        aojVerdict(() -> new Main().check(aojFile(\"input.txt\"), aojFile(\"answer.txt\"), aojFile(\"output.txt\")));\n    }\n".to_string(),
        "checker output" => "    public static void main(String[] args) {\n        aojVerdict(() -> new Main().check(aojOpen(\"input.txt\")));\n    }\n".to_string(),
        "checker answer" => "    public static void main(String[] args) {\n        aojVerdict(() -> new Main().check(aojOpen(\"input.txt\"), aojOpen(\"answer.txt\")));\n    }\n".to_string(),
        _ => match typed {
            None => "    public static void main(String[] args) {\n        aojVerdict(() -> new Main().valid(aojSplit(aojStdin(), false)));\n    }\n".to_string(),
            Some((ps, name)) => {
                let mut s = String::from("    public static void main(String[] args) {\n        aojVerdict(() -> {\n            aojTok = new StringTokenizer(aojStdin());\n            Main m = new Main();\n            long K = aojInt();\n            for (long k = 0; k < K; k++) {\n");
                for (i, p) in ps.iter().enumerate() {
                    let (ty, read) = match p.of {
                        Of::Int => ("long", "aojInt"),
                        Of::Ints => ("long[]", "aojInts"),
                        Of::Grid => ("long[][]", "aojGrid"),
                        Of::Text => ("String", "aojText"),
                    };
                    s += &format!("                {ty} p{i} = {read}();\n");
                }
                let args = (0..ps.len()).map(|i| format!("p{i}")).collect::<Vec<_>>().join(", ");
                s += &format!("                if (!m.{name}({args})) return false;\n            }}\n            return true;\n        }});\n    }}\n");
                s
            }
        },
    };
    let indented: String = code.lines().map(|l| format!("    {l}\n")).collect();
    format!("{JAVA_HEAD}{indented}\n{main}}}\n")
}

/* ------------------------------------------------------------------- Rust */

const RUST_HEAD: &str = r#"#![allow(unused, dead_code, non_snake_case)]
use std::collections::*;

pub struct Rng {
    s: u64,
}

impl Rng {
    fn raw(&mut self) -> u64 {
        self.s = self.s.wrapping_add(0x9E37_79B9_7F4A_7C15);
        let mut z = self.s;
        z = (z ^ (z >> 30)).wrapping_mul(0xBF58_476D_1CE4_E5B9);
        z = (z ^ (z >> 27)).wrapping_mul(0x94D0_49BB_1331_11EB);
        z ^ (z >> 31)
    }
    /// An integer in [lo, hi].
    pub fn next<A: TryInto<i64>, B: TryInto<i64>>(&mut self, lo: A, hi: B) -> i64 {
        let lo: i64 = lo.try_into().ok().expect("lo fits in i64");
        let hi: i64 = hi.try_into().ok().expect("hi fits in i64");
        let span = (hi.wrapping_sub(lo) as u64).wrapping_add(1);
        if span == 0 { self.raw() as i64 } else { lo.wrapping_add((self.raw() % span) as i64) }
    }
    fn below(&mut self, n: usize) -> usize {
        self.next(0, n as i64 - 1) as usize
    }
    pub fn pick<'a, T>(&mut self, v: &'a [T]) -> &'a T {
        &v[self.below(v.len())]
    }
    pub fn shuffle<T>(&mut self, v: &mut [T]) {
        for i in (1..v.len()).rev() {
            let j = self.below(i + 1);
            v.swap(i, j);
        }
    }
    pub fn perm<N: TryInto<i64>>(&mut self, n: N) -> Vec<i64> {
        let n: i64 = n.try_into().ok().expect("n fits in i64");
        let mut p: Vec<i64> = (1..=n).collect();
        self.shuffle(&mut p);
        p
    }
    pub fn word<N: TryInto<i64>>(&mut self, n: N, alphabet: &str) -> String {
        let n: i64 = n.try_into().ok().expect("n fits in i64");
        let chars: Vec<char> = alphabet.chars().collect();
        (0..n).map(|_| *self.pick(&chars)).collect()
    }
}

fn aoj_split(text: &str, trim: bool) -> Vec<String> {
    let mut v: Vec<String> = text
        .split('\n')
        .map(|l| l.strip_suffix('\r').unwrap_or(l))
        .map(|l| if trim { l.trim_end_matches([' ', '\t']) } else { l })
        .map(String::from)
        .collect();
    while v.last().is_some_and(|l| l.is_empty()) {
        v.pop();
    }
    v
}
fn aoj_text(path: &str) -> String {
    String::from_utf8_lossy(&std::fs::read(path).unwrap_or_default()).into_owned()
}
fn aoj_file(path: &str) -> Vec<String> {
    aoj_split(&aoj_text(path), true)
}
fn aoj_stdin() -> String {
    let mut s = String::new();
    std::io::Read::read_to_string(&mut std::io::stdin(), &mut s).expect("stdin reads");
    s
}
struct AojTokens(std::vec::IntoIter<String>);
impl AojTokens {
    fn int(&mut self) -> i64 { self.0.next().expect("a token").parse().expect("an integer") }
    fn ints(&mut self) -> Vec<i64> { let n = self.int(); (0..n).map(|_| self.int()).collect() }
    fn grid(&mut self) -> Vec<Vec<i64>> {
        let (r, c) = (self.int(), self.int());
        (0..r).map(|_| (0..c).map(|_| self.int()).collect()).collect()
    }
    fn text(&mut self) -> String { if self.int() == 0 { String::new() } else { self.0.next().expect("a token") } }
}

"#;

fn rust(kind: &str, code: &str, typed: Typed) -> String {
    let main = match kind {
        "generator" => "fn main() {\n    let seed: u64 = aoj_stdin().split_whitespace().next().expect(\"a seed\").parse().expect(\"a seed\");\n    let mut rnd = Rng { s: seed };\n    generate(&mut rnd);\n    std::io::Write::flush(&mut std::io::stdout()).ok();\n}\n".to_string(),
        "checker" => "fn main() {\n    let ok = check(&aoj_file(\"input.txt\"), &aoj_file(\"answer.txt\"), &aoj_file(\"output.txt\"));\n    std::process::exit(if ok { 0 } else { 1 });\n}\n".to_string(),
        "checker output" => "fn main() {\n    let ok = check(&aoj_text(\"input.txt\"));\n    std::process::exit(if ok { 0 } else { 1 });\n}\n".to_string(),
        "checker answer" => "fn main() {\n    let ok = check(&aoj_text(\"input.txt\"), &aoj_text(\"answer.txt\"));\n    std::process::exit(if ok { 0 } else { 1 });\n}\n".to_string(),
        _ => match typed {
            None => "fn main() {\n    let ok = valid(&aoj_split(&aoj_stdin(), false));\n    std::process::exit(if ok { 0 } else { 1 });\n}\n".to_string(),
            Some((ps, name)) => {
                let mut s = String::from("fn main() {\n    let toks: Vec<String> = aoj_stdin().split_whitespace().map(String::from).collect();\n    let mut t = AojTokens(toks.into_iter());\n    let k = t.int();\n    for _ in 0..k {\n");
                for (i, p) in ps.iter().enumerate() {
                    let read = match p.of {
                        Of::Int => "int",
                        Of::Ints => "ints",
                        Of::Grid => "grid",
                        Of::Text => "text",
                    };
                    s += &format!("        let p{i} = t.{read}();\n");
                }
                let args = ps
                    .iter()
                    .enumerate()
                    .map(|(i, p)| if p.of == Of::Int { format!("p{i}") } else { format!("&p{i}") })
                    .collect::<Vec<_>>()
                    .join(", ");
                s += &format!("        if !{name}({args}) {{\n            std::process::exit(1);\n        }}\n    }}\n}}\n");
                s
            }
        },
    };
    format!("{RUST_HEAD}{code}\n\n{main}")
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::rules::validate::{Validation, validate};

    fn field(kind: &str, names: &str, count: &str, of: &str) -> Field {
        Field {
            names: names.into(),
            count: count.into(),
            of: of.into(),
            ..Field::new(kind)
        }
    }

    #[test]
    fn a_validator_is_handed_the_repeated_block_once_per_name() {
        let format = vec![
            field("ints", "t", "", ""),
            field("repeat", "", "t", ""),
            field("ints", "n m", "", ""),
            field("sized", "", "n", "a[i]"),
            field("ints", "n", "", ""),
        ];
        let (ps, per_case) = params(&format);
        let got: Vec<_> = ps.iter().map(|p| (p.name.as_str(), p.of)).collect();
        assert_eq!(got, [("n", Of::Int), ("m", Of::Int), ("a", Of::Ints)]);
        assert!(per_case);
    }

    #[test]
    fn the_stream_carries_each_call_in_the_order_its_parameters_are_declared() {
        let format = vec![
            field("ints", "t", "", ""),
            field("repeat", "", "t", ""),
            field("ints", "n", "", ""),
            field("array", "", "n", "a"),
            field("string", "", "", "s"),
        ];
        let Validation::Ok { parsed, .. } = validate("2\n3\n1 2 3\nab\n1\n9\nz\n", &format, &[], &[]) else {
            panic!("the file is valid");
        };
        assert_eq!(stream(&parsed, &format), "2\n3\n3 1 2 3\n2 ab\n1\n1 9\n1 z\n");
    }

    #[test]
    fn a_seed_is_fixed_per_id_and_differs_between_ids() {
        assert_eq!(seed(""), 0xcbf2_9ce4_8422_2325);
        assert_eq!(seed("a"), 0xaf63_dc4c_8601_ec8c);
        assert_ne!(seed("t1"), seed("t2"));
    }

    #[test]
    fn a_validator_is_typed_only_when_the_format_names_something() {
        let typed = wrap("validator", "cpp20", "bool valid(long long n) { return true; }", &[field("ints", "n", "", "")]);
        assert!(typed.contains("auto p0 = aoj_int();") && typed.contains("valid(p0)"));
        let lines = wrap("validator", "cpp20", "bool valid(vector<string> input) { return true; }", &[]);
        assert!(lines.contains("valid(aoj_split(cin, false))"));
        assert_eq!(wrap("solution", "rust", "fn main() {}", &[]), "fn main() {}");
    }
}

