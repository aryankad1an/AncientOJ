//! The setter writes a function: `generate`, `valid` or `check`. The judge runs whole programs. These are the programs around
//! those functions, one per kind and language. The reference solution is a
//! whole program already and runs as written.
//!
//! - A generator reads a seed from stdin and prints one test file.
//! - A validator has the test file on stdin, as a solution would; exit 0 is
//!   valid, 1 is not.
//! - A checker has the submission's output on stdin, and is handed
//!   `input.txt` and `answer.txt` as streams; exit 0 accepts,
//!   1 rejects. One written before that is handed all three files as lines.
//!
//! Anything else, including an exception the setter's code throws in its function
//! or outside it, is an exit that is neither 0 nor 1, which the caller reports as
//! the program failing. Python and Java exit with 1 on their own when code outside
//! the function throws, so their wrappers see to it that they do not.

/// FNV-1a of a test's id: the seed its script is run with, so a test prints
/// the same file at every build.
pub fn seed(test_id: &str) -> u64 {
    test_id.bytes().fold(0xcbf2_9ce4_8422_2325, |h, b| {
        (h ^ u64::from(b)).wrapping_mul(0x0100_0000_01b3)
    })
}

/// The whole program for a kind, in a language, around the setter's code.
pub fn wrap(kind: &str, lang: &str, code: &str) -> String {
    match (kind, lang) {
        ("solution", _) => code.to_string(),
        (_, "python3") => python(kind, code),
        (_, "java17") => java(kind, code),
        (_, "rust") => rust(kind, code),
        _ => cpp(kind, code),
    }
}

/// The program around a setter's checker, by what it says it reads: see
/// `Checker::reads`.
pub fn wrap_checker(reads: &str, lang: &str, code: &str) -> String {
    let kind = if reads.is_empty() { "checker lines" } else { "checker" };
    wrap(kind, lang, code)
}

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

"#;

fn cpp(kind: &str, code: &str) -> String {
    let main = match kind {
        "generator" => "int main() {\n    unsigned long long seed;\n    if (!(cin >> seed)) return 2;\n    Rng rnd(seed);\n    generate(rnd);\n    fflush(stdout);\n    return 0;\n}\n",
        "checker lines" => "int main() {\n    auto in = aoj_file(\"input.txt\"), ans = aoj_file(\"answer.txt\"), out = aoj_file(\"output.txt\");\n    return check(in, ans, out) ? 0 : 1;\n}\n",
        "checker" => "int main() {\n    ifstream inp(\"input.txt\"), ans(\"answer.txt\");\n    return check(inp, ans) ? 0 : 1;\n}\n",
        _ => "int main() {\n    return valid() ? 0 : 1;\n}\n",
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

/// Goes before the setter's code: what it throws as it is read is no answer.
const PY_THROWN: &str = r#"
def _aoj_thrown(*thrown):
    traceback.print_exception(*thrown)
    sys.stderr.flush()
    import os
    os._exit(3)


sys.excepthook = _aoj_thrown

"#;

fn python(kind: &str, code: &str) -> String {
    let main = match kind {
        "generator" => "\n\n_aoj_seed = int(sys.stdin.read().split()[0])\ngenerate(Rng(_aoj_seed))\nsys.stdout.flush()\n",
        "checker lines" => "\n\n_aoj_verdict(lambda: check(_aoj_file(\"input.txt\"), _aoj_file(\"answer.txt\"), _aoj_file(\"output.txt\")))\n",
        "checker" => "\n\n_aoj_verdict(lambda: check(_aoj_open(\"input.txt\"), _aoj_open(\"answer.txt\")))\n",
        _ => "\n\n_aoj_verdict(valid)\n",
    };
    let thrown = if kind == "generator" { "" } else { PY_THROWN };
    format!("{PY_HEAD}{thrown}\n{code}{main}")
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
    interface AojCall { boolean run() throws Exception; }
    static void aojVerdict(AojCall call) {
        boolean ok;
        try { ok = call.run(); } catch (Throwable t) { t.printStackTrace(); System.exit(3); return; }
        System.exit(ok ? 0 : 1);
    }

"#;

fn java(kind: &str, code: &str) -> String {
    let main = match kind {
        "generator" => "    public static void main(String[] args) throws Exception {\n        long seed = Long.parseUnsignedLong(aojStdin().trim().split(\"\\\\s+\")[0]);\n        new Setter().generate(new Rng(seed));\n        System.out.flush();\n    }\n",
        "checker lines" => "    public static void main(String[] args) {\n        aojVerdict(() -> new Setter().check(aojFile(\"input.txt\"), aojFile(\"answer.txt\"), aojFile(\"output.txt\")));\n    }\n",
        "checker" => "    public static void main(String[] args) {\n        aojVerdict(() -> new Setter().check(aojOpen(\"input.txt\"), aojOpen(\"answer.txt\")));\n    }\n",
        _ => "    public static void main(String[] args) {\n        aojVerdict(() -> new Setter().valid());\n    }\n",
    };
    // a class of its own, so that what its fields throw is thrown once aojVerdict has called it
    let indented: String = code.lines().map(|l| format!("        {l}\n")).collect();
    format!("{JAVA_HEAD}    static class Setter {{\n{indented}    }}\n\n{main}}}\n")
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

"#;

fn rust(kind: &str, code: &str) -> String {
    let main = match kind {
        "generator" => "fn main() {\n    let seed: u64 = aoj_stdin().split_whitespace().next().expect(\"a seed\").parse().expect(\"a seed\");\n    let mut rnd = Rng { s: seed };\n    generate(&mut rnd);\n    std::io::Write::flush(&mut std::io::stdout()).ok();\n}\n",
        "checker lines" => "fn main() {\n    let ok = check(&aoj_file(\"input.txt\"), &aoj_file(\"answer.txt\"), &aoj_file(\"output.txt\"));\n    std::process::exit(if ok { 0 } else { 1 });\n}\n",
        "checker" => "fn main() {\n    let ok = check(&aoj_text(\"input.txt\"), &aoj_text(\"answer.txt\"));\n    std::process::exit(if ok { 0 } else { 1 });\n}\n",
        _ => "fn main() {\n    let ok = valid();\n    std::process::exit(if ok { 0 } else { 1 });\n}\n",
    };
    format!("{RUST_HEAD}{code}\n\n{main}")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_seed_is_fixed_per_id_and_differs_between_ids() {
        assert_eq!(seed(""), 0xcbf2_9ce4_8422_2325);
        assert_eq!(seed("a"), 0xaf63_dc4c_8601_ec8c);
        assert_ne!(seed("t1"), seed("t2"));
    }
}
