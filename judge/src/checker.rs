//! How a program's output is compared with a test's answer (PRD P3). A custom
//! checker is a program, and runs in the worker; everything else is here.

use crate::model::{CheckerKind, CheckerSpec};

/// The verdict of an in-process comparison. A custom checker is never asked here.
pub fn check(spec: &CheckerSpec, output: &[u8], answer: &[u8]) -> bool {
    match spec.kind {
        CheckerKind::Exact => normalize(output) == normalize(answer),
        CheckerKind::Tokens | CheckerKind::Custom => tokens(output).eq(tokens(answer)),
        CheckerKind::Ints => ints(output, answer),
        CheckerKind::Yesno => yesno(output, answer),
        CheckerKind::Float => float(output, answer, spec.eps.unwrap_or(1e-6)),
    }
}

/// `\r\n` read as `\n`, and no whitespace at the end of the file.
fn normalize(b: &[u8]) -> Vec<u8> {
    let mut out = Vec::with_capacity(b.len());
    for (i, &c) in b.iter().enumerate() {
        if c == b'\r' && b.get(i + 1) == Some(&b'\n') {
            continue;
        }
        out.push(c);
    }
    let end = out.trim_ascii_end().len();
    out.truncate(end);
    out
}

fn tokens(b: &[u8]) -> impl Iterator<Item = &[u8]> {
    b.split(|c| c.is_ascii_whitespace())
        .filter(|t| !t.is_empty())
}

fn int(t: &[u8]) -> Option<i64> {
    std::str::from_utf8(t).ok()?.parse().ok()
}

/// As many integers in each, equal one by one: `007` is `7`.
fn ints(output: &[u8], answer: &[u8]) -> bool {
    let (mut o, mut a) = (tokens(output), tokens(answer));
    loop {
        match (o.next(), a.next()) {
            (None, None) => return true,
            (Some(x), Some(y)) => match (int(x), int(y)) {
                (Some(x), Some(y)) if x == y => {}
                _ => return false,
            },
            _ => return false,
        }
    }
}

/// One word each, YES or NO in any case, and the same one.
fn yesno(output: &[u8], answer: &[u8]) -> bool {
    let one = |b: &[u8]| -> Option<String> {
        let mut t = tokens(b);
        let word = t.next()?.to_ascii_lowercase();
        (t.next().is_none() && (word == b"yes" || word == b"no"))
            .then(|| String::from_utf8_lossy(&word).into_owned())
    };
    matches!((one(output), one(answer)), (Some(x), Some(y)) if x == y)
}

/// Token by token; two reals agree within `eps` absolutely or relatively, and
/// anything that is not a real has to match exactly.
fn float(output: &[u8], answer: &[u8], eps: f64) -> bool {
    let real = |t: &[u8]| -> Option<f64> {
        let v: f64 = std::str::from_utf8(t).ok()?.parse().ok()?;
        v.is_finite().then_some(v)
    };
    let (mut o, mut a) = (tokens(output), tokens(answer));
    loop {
        match (o.next(), a.next()) {
            (None, None) => return true,
            (Some(x), Some(y)) => match (real(x), real(y)) {
                (Some(x), Some(y)) => {
                    if (x - y).abs() > eps * y.abs().max(1.0) {
                        return false;
                    }
                }
                _ if x == y => {}
                _ => return false,
            },
            _ => return false,
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use CheckerKind::*;

    fn spec(kind: CheckerKind) -> CheckerSpec {
        CheckerSpec {
            kind,
            eps: Some(1e-6),
            ..CheckerSpec::default()
        }
    }

    fn ok(kind: CheckerKind, output: &[u8], answer: &[u8]) -> bool {
        check(&spec(kind), output, answer)
    }

    #[test]
    fn exact_ignores_crlf_and_the_end_of_the_file() {
        assert!(ok(Exact, b"1 2\r\n3\r\n\n  ", b"1 2\n3"));
    }

    #[test]
    fn exact_rejects_different_spacing_inside_the_file() {
        assert!(!ok(Exact, b"1  2\n3", b"1 2\n3"));
        assert!(!ok(Exact, b"1 2 \n3", b"1 2\n3"));
        assert!(!ok(Exact, b"1 2 3", b"1 2\n3"));
    }

    #[test]
    fn tokens_ignores_how_words_are_spaced() {
        assert!(ok(Tokens, b"  1\t2\r\n\n3 ", b"1 2 3\n"));
    }

    #[test]
    fn tokens_rejects_a_missing_extra_or_different_word() {
        assert!(!ok(Tokens, b"1 2", b"1 2 3"));
        assert!(!ok(Tokens, b"1 2 3 4", b"1 2 3"));
        assert!(!ok(Tokens, b"1 2 03", b"1 2 3"));
    }

    #[test]
    fn ints_reads_numbers_so_zero_padding_and_a_plus_sign_agree() {
        assert!(ok(Ints, b"007 +3\n-0", b"7 3 0"));
        assert!(!ok(Ints, b"7 3", b"7 3 0"));
        assert!(!ok(Ints, b"7 x", b"7 x"));
        assert!(!ok(Ints, b"99999999999999999999", b"99999999999999999999"));
    }

    #[test]
    fn yesno_takes_one_word_in_any_case_and_nothing_else() {
        assert!(ok(Yesno, b"yEs\n", b"YES"));
        assert!(!ok(Yesno, b"NO", b"YES"));
        assert!(!ok(Yesno, b"YES YES", b"YES"));
        assert!(!ok(Yesno, b"maybe", b"maybe"));
    }

    #[test]
    fn float_accepts_within_eps_absolutely_or_relatively() {
        assert!(ok(Float, b"0.3000005", b"0.3"));
        assert!(!ok(Float, b"0.300002", b"0.3"));
        // relative for large answers: 1e9 with an error of 500 is within 1e-6
        assert!(ok(Float, b"1000000500", b"1e9"));
        assert!(!ok(Float, b"1000002000", b"1e9"));
    }

    #[test]
    fn tiny_tolerances_do_not_get_an_extra_absolute_allowance() {
        let tiny = CheckerSpec { eps: Some(1e-18), ..spec(Float) };
        assert!(check(&tiny, b"1e-18", b"0"));
        assert!(!check(&tiny, b"2e-18", b"0"));
        for bad in ["NaN", "inf", "-Inf", "1e999"] {
            assert!(!check(&tiny, bad.as_bytes(), b"0"));
        }
    }

    #[test]
    fn float_compares_words_exactly_and_counts_tokens() {
        assert!(ok(Float, b"case 1.0000001", b"case 1"));
        assert!(!ok(Float, b"Case 1", b"case 1"));
        assert!(!ok(Float, b"1 2", b"1"));
    }
}
