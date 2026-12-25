//! A project's document, field for field as `frontend/lib/projects/model.ts`.
//! Every field has a default, so a document stored before a field existed, or
//! a patch that carries one key, still reads.

use serde::{Deserialize, Serialize};
use serde_json::Value;

use crate::vocab;

#[derive(Clone, Debug, Default, Serialize, Deserialize, PartialEq)]
#[serde(default, rename_all = "camelCase")]
pub struct Meta {
    pub title: String,
    pub origin: String,
    pub time_ms: i64,
    pub memory_mb: i64,
}

#[derive(Clone, Debug, Default, Serialize, Deserialize, PartialEq)]
#[serde(default)]
pub struct Prose {
    pub statement: String,
    pub input: String,
    pub output: String,
    pub notes: String,
}

#[derive(Clone, Debug, Default, Serialize, Deserialize, PartialEq)]
#[serde(default)]
pub struct Bound {
    pub id: String,
    pub name: String,
    pub lo: String,
    pub hi: String,
    pub note: String,
}

#[derive(Clone, Debug, Default, Serialize, Deserialize, PartialEq)]
#[serde(default)]
pub struct SumRule {
    pub id: String,
    pub over: String,
    pub limit: String,
}

#[derive(Clone, Debug, Default, Serialize, Deserialize, PartialEq)]
#[serde(default)]
pub struct Fact {
    pub id: String,
    pub text: String,
}

#[derive(Clone, Debug, Default, Serialize, Deserialize, PartialEq)]
#[serde(default)]
pub struct Field {
    pub id: String,
    pub kind: String,
    pub names: String,
    pub count: String,
    pub cols: String,
    pub of: String,
    pub alphabet: String,
}

impl Field {
    pub fn new(kind: &str) -> Field {
        Field {
            kind: kind.into(),
            alphabet: "lower".into(),
            ..Field::default()
        }
    }
}

#[derive(Clone, Debug, Default, Serialize, Deserialize, PartialEq)]
#[serde(default)]
pub struct Program {
    pub lang: String,
    pub code: String,
}

#[derive(Clone, Debug, Default, Serialize, Deserialize, PartialEq)]
#[serde(default)]
pub struct Validator {
    pub on: bool,
    pub lang: String,
    pub code: String,
}

#[derive(Clone, Debug, Default, Serialize, Deserialize, PartialEq)]
#[serde(default)]
pub struct Test {
    pub id: String,
    /// `manual` is typed out; `script` is printed by `code`
    pub origin: String,
    pub sample: bool,
    pub input: String,
    /// `solution` or `custom`
    pub answer: String,
    pub expected: String,
    pub note: String,
    pub lang: String,
    pub code: String,
    /// what the script's random values start from; empty, it comes from the id
    pub seed: String,
}

impl Checker {
    /// The reals checker's tolerance, when it is a number above 0 and below 1:
    /// what `toleranceOk` in `frontend/lib/labs/vocab.ts` accepts.
    pub fn tolerance(&self) -> Option<f64> {
        self.eps.trim().parse::<f64>().ok().filter(|x| *x > 0.0 && *x < 1.0)
    }
}

impl Test {
    pub fn scripted(&self) -> bool {
        self.origin == "script"
    }
    /// The number the script is handed: the setter's, or else one of the test's own.
    pub fn seeded(&self) -> u64 {
        self.seed.trim().parse().unwrap_or_else(|_| crate::programs::seed(&self.id))
    }
    pub fn from_solution(&self) -> bool {
        self.answer != "custom"
    }
}

#[derive(Clone, Debug, Default, Serialize, Deserialize, PartialEq)]
#[serde(default)]
pub struct Checker {
    pub mode: String,
    pub builtin: String,
    pub eps: String,
    pub note: String,
    pub lang: String,
    pub code: String,
    /// what the program is handed beside the output on its stdin: `output`, the
    /// input; `answer`, the input and the answer. Empty, it was written when a
    /// checker was handed all three files as lines.
    pub reads: String,
}

/// Everything about a project the setter types, kept as one JSON document.
#[derive(Clone, Debug, Default, Serialize, Deserialize, PartialEq)]
#[serde(default)]
pub struct Doc {
    pub meta: Meta,
    pub doc: Prose,
    pub bounds: Vec<Bound>,
    pub sums: Vec<SumRule>,
    pub facts: Vec<Fact>,
    pub format: Vec<Field>,
    pub validator: Validator,
    pub solution: Program,
    pub tests: Vec<Test>,
    pub checker: Checker,
}

/// The keys a patch may carry, besides `name`.
pub const KEYS: [&str; 10] = [
    "meta",
    "doc",
    "bounds",
    "sums",
    "facts",
    "format",
    "validator",
    "solution",
    "tests",
    "checker",
];

pub fn new_id(len: usize) -> String {
    use rand::Rng;
    const CHARS: &[u8] = b"abcdefghijklmnopqrstuvwxyz0123456789";
    let mut r = rand::thread_rng();
    (0..len)
        .map(|_| CHARS[r.gen_range(0..CHARS.len())] as char)
        .collect()
}

impl Doc {
    /// What a new project starts with: the frontend's `blankProject`.
    pub fn blank() -> Doc {
        let d = vocab::defaults();
        Doc {
            meta: Meta {
                origin: "AncientOJ".into(),
                time_ms: d.time_ms,
                memory_mb: d.memory_mb,
                ..Meta::default()
            },
            doc: Prose::default(),
            bounds: vec![Bound {
                id: new_id(7),
                name: "n".into(),
                lo: "1".into(),
                ..Bound::default()
            }],
            format: vec![Field {
                id: new_id(7),
                names: "n".into(),
                ..Field::new("ints")
            }],
            validator: Validator {
                on: false,
                lang: "cpp20".into(),
                code: vocab::starter("validator", "cpp20"),
            },
            solution: Program {
                lang: "cpp20".into(),
                code: vocab::starter("solution", "cpp20"),
            },
            tests: vec![Test {
                id: new_id(7),
                origin: "manual".into(),
                sample: true,
                answer: "solution".into(),
                lang: "cpp20".into(),
                ..Test::default()
            }],
            checker: Checker {
                mode: "builtin".into(),
                builtin: "wcmp".into(),
                eps: "1e-6".into(),
                lang: "cpp20".into(),
                code: vocab::starter("checker", "cpp20"),
                reads: "output".into(),
                ..Checker::default()
            },
            ..Doc::default()
        }
    }

    pub fn from_value(v: &Value) -> Doc {
        serde_json::from_value(v.clone()).unwrap_or_default()
    }

    pub fn to_value(&self) -> Value {
        serde_json::to_value(self).expect("a document serializes")
    }
}

/// One key of a patch, read as its type and written back as it was read, so
/// nothing that does not belong in the document is kept. `None` when it does
/// not parse.
pub fn normalize(key: &str, v: &Value) -> Option<Value> {
    fn as_<T: Serialize + for<'de> Deserialize<'de>>(v: &Value) -> Option<Value> {
        serde_json::from_value::<T>(v.clone())
            .ok()
            .map(|t| serde_json::to_value(t).expect("serializes"))
    }
    match key {
        "meta" => as_::<Meta>(v),
        "doc" => as_::<Prose>(v),
        "bounds" => as_::<Vec<Bound>>(v),
        "sums" => as_::<Vec<SumRule>>(v),
        "facts" => as_::<Vec<Fact>>(v),
        "format" => as_::<Vec<Field>>(v),
        "validator" => as_::<Validator>(v),
        "solution" => as_::<Program>(v),
        "tests" => as_::<Vec<Test>>(v),
        "checker" => as_::<Checker>(v),
        _ => None,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn a_patch_key_drops_what_the_document_does_not_keep() {
        let got = normalize(
            "tests",
            &json!([{"id": "a", "origin": "script", "generated": "huge", "code": "x"}]),
        )
        .unwrap();
        assert_eq!(got[0]["code"], "x");
        assert!(got[0].get("generated").is_none());
    }

    #[test]
    fn a_tolerance_is_a_number_above_0_and_below_1() {
        let at = |eps: &str| Checker { eps: eps.into(), ..Checker::default() }.tolerance();
        assert_eq!(at(" 1e-6 "), Some(1e-6));
        assert_eq!(at("0.25"), Some(0.25));
        for bad in ["", "0", "1", "-1e-6", "1e-6x", "NaN", "inf"] {
            assert_eq!(at(bad), None, "{bad:?}");
        }
    }

    #[test]
    fn a_patch_key_of_the_wrong_shape_or_name_is_refused() {
        assert!(normalize("tests", &json!({"id": "a"})).is_none());
        assert!(normalize("files", &json!([])).is_none());
    }
}
