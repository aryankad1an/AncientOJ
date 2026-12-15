//! How a program's output is compared with a test's answer (PRD P3).

use crate::model::CheckerKind;

pub fn check(kind: CheckerKind, output: &[u8], answer: &[u8]) -> bool {
    match kind {
        CheckerKind::Exact => normalize(output) == normalize(answer),
        CheckerKind::Tokens => tokens(output).eq(tokens(answer)),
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

#[cfg(test)]
mod tests {
    use super::*;
    use CheckerKind::*;

    #[test]
    fn exact_ignores_crlf_and_the_end_of_the_file() {
        assert!(check(Exact, b"1 2\r\n3\r\n\n  ", b"1 2\n3"));
    }

    #[test]
    fn exact_rejects_different_spacing_inside_the_file() {
        assert!(!check(Exact, b"1  2\n3", b"1 2\n3"));
        assert!(!check(Exact, b"1 2 \n3", b"1 2\n3"));
        assert!(!check(Exact, b"1 2 3", b"1 2\n3"));
    }

    #[test]
    fn tokens_ignores_how_words_are_spaced() {
        assert!(check(Tokens, b"  1\t2\r\n\n3 ", b"1 2 3\n"));
    }

    #[test]
    fn tokens_rejects_a_missing_extra_or_different_word() {
        assert!(!check(Tokens, b"1 2", b"1 2 3"));
        assert!(!check(Tokens, b"1 2 3 4", b"1 2 3"));
        assert!(!check(Tokens, b"1 2 03", b"1 2 3"));
    }
}
