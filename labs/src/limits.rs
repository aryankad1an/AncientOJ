//! How long each part of a project may be, so that nobody fills the database
//! with what no problem needs. The numbers are in `frontend/data/labs.json`,
//! where the forms read them too.

use serde_json::Value;

use crate::vocab;

/// What is written at length, each held to a limit of its own. Any other text is a
/// word or two: an id, a name, a count.
const LONG: [&str; 11] =
    ["title", "origin", "statement", "input", "output", "notes", "code", "expected", "note", "name", "about"];
const SHORT: usize = 200;

fn grouped(n: usize) -> String {
    let digits = n.to_string();
    let mut out = String::new();
    for (i, d) in digits.chars().enumerate() {
        if i > 0 && (digits.len() - i) % 3 == 0 {
            out.push(',');
        }
        out.push(d);
    }
    out
}

fn chars(what: &str, v: &Value, key: &str, most: usize) -> Option<String> {
    let s = v[key].as_str().unwrap_or_default();
    // a text of fewer bytes has fewer characters still
    (s.len() > most && s.chars().count() > most).then(|| format!("{what} is over {} characters", grouped(most)))
}

fn bytes(what: &str, v: &Value, key: &str, most: usize) -> Option<String> {
    let size = if most >> 20 > 0 { format!("{} MB", most >> 20) } else { format!("{} kB", most >> 10) };
    (v[key].as_str().unwrap_or_default().len() > most).then(|| format!("{what} is over {size}"))
}

fn short(v: &Value) -> bool {
    match v {
        Value::Array(a) => a.iter().all(short),
        Value::Object(m) => m.iter().all(|(k, v)| LONG.contains(&k.as_str()) || short(v)),
        Value::String(s) => s.len() <= SHORT || s.chars().count() <= SHORT,
        _ => true,
    }
}

/// The first part of a patch's `key` that is longer than a project keeps, as a sentence says it.
pub fn too_long(key: &str, v: &Value) -> Option<String> {
    let most = vocab::limits();
    let rows = v.as_array().map(Vec::as_slice).unwrap_or_default();
    let named = match key {
        "meta" => chars("the public title", v, "title", most.title)
            .or_else(|| chars("the source", v, "origin", most.origin)),
        "doc" => [
            ("the statement", "statement"), ("the input format", "input"),
            ("the output format", "output"), ("the notes section", "notes"),
        ]
        .into_iter()
        .find_map(|(what, key)| chars(what, v, key, most.prose)),
        "format" => (rows.len() > most.fields).then(|| format!("an input format has at most {} fields", most.fields)),
        "solution" => bytes("the reference solution", v, "code", most.code_bytes),
        "checker" => bytes("the checker", v, "code", most.code_bytes),
        "validator" => bytes("the validator", v, "code", most.code_bytes),
        "templates" => rows.iter().find_map(|t| {
            bytes(&format!("the template {}", t["name"].as_str().unwrap_or_default()), t, "code", most.code_bytes)
        }),
        "tests" => {
            let (mut samples, mut rest) = (0, 0);
            rows.iter().find_map(|t| {
                // as Labs calls them: S1 and on for the samples, T1 and on for the rest
                let (kind, n) = if t["sample"] == true { ('S', &mut samples) } else { ('T', &mut rest) };
                *n += 1;
                let of = |what: &str| format!("the {what} of {kind}{n}");
                bytes(&of("input"), t, "input", most.typed_bytes)
                    .or_else(|| bytes(&of("expected output"), t, "expected", most.typed_bytes))
                    .or_else(|| bytes(&of("script"), t, "code", most.code_bytes))
                    .or_else(|| chars(&of("explanation"), t, "note", most.note))
            })
        }
        _ => None,
    };
    named.or_else(|| (!short(v)).then(|| format!("{key} has a value over {SHORT} characters")))
}
