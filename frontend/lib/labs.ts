/**
 * The tools a problem is built with: the constraint verifier, the input
 * validator and the checker. Every rule lives here; the UI renders what these
 * return and holds no parsing of its own.
 */
import labsJson from "@/data/labs.json";
import type { Checker } from "./content";

/* ------------------------------------------------------------- vocabulary */

export type Named = { id: string; label: string; hint?: string };

type Builtin = Named & { compare: CheckerKind; eps?: string };

/** One row of a reference table: the thing you want, and how it is written. */
export type Recipe = {
  what: string;
  how: string;
  /** the heading it sits under */ group?: string;
};

/** Recipes in the order given, gathered under the heading each names. */
export const byGroup = (rows: Recipe[]): { group: string; rows: Recipe[] }[] => {
  const out: { group: string; rows: Recipe[] }[] = [];
  rows.forEach((r) => {
    const group = r.group ?? "";
    const last = out[out.length - 1];
    if (last && last.group === group) last.rows.push(r);
    else out.push({ group, rows: [r] });
  });
  return out;
};

type LabsFile = {
  defaults: { timeMs: number; memoryMb: number; maxTests: number };
  types: Named[];
  tabs: Named[];
  prose: Named[];
  checkers: Named[];
  builtins: Builtin[];
  fields: Named[];
  alphabets: (Named & { chars: string })[];
  origins: Named[];
  /** what can be written in a statement, per language it is written in */
  syntax: Record<string, Recipe[]>;
  /** the picture the guide's figure examples place */
  sample: { name: string; src: string; w: number; h: number };
  /** how to finish the checker, the validator and a test script */
  guides: Record<string, Recipe[]>;
  /** the file around each function, per kind of program and per language */
  frames: Record<string, Record<string, Frame>>;
  /** the calls a kind of program is handed, per language */
  toolkits: Record<string, Record<string, Recipe[]>>;
};

/** A program as a function: the lines above, the body that is stored, the lines that close it. */
export type Frame = { head: string; body: string; tail: string };

const file = labsJson as LabsFile;

export const LABS = file.defaults;
export const PROJECT_TYPES = file.types;
export const TABS = file.tabs;
export const PROSE = file.prose;
export const CHECKERS = file.checkers;
export const BUILTINS = file.builtins;
export const FIELDS = file.fields;
export const ALPHABETS = file.alphabets;
export const ORIGINS = file.origins;
export const SYNTAX = file.syntax;

/** Resolves the guide's own example picture, so a figure example draws one. */
export const sampleResolve = (name: string) =>
  name.trim() === file.sample.name
    ? { src: file.sample.src, w: file.sample.w, h: file.sample.h }
    : null;
export const GUIDES = file.guides;
export const FRAMES = file.frames;
export const TOOLKITS = file.toolkits;

/** Which of the three programs a code field is editing. */
export type ProgramKind = "checker" | "validator" | "generator" | "solution";

const EMPTY_FRAME: Frame = { head: "", body: "", tail: "" };

/** The shipped frame, before the declared format has had its say. */
export const frameOf = (kind: ProgramKind, lang: string): Frame =>
  FRAMES[kind]?.[lang] ?? EMPTY_FRAME;

const joinFrame = (f: Frame) => [f.head, f.body, f.tail].filter((s) => s !== "").join("\n");

/** The whole function as it starts out: signature, a worked body, and the brace that closes it. */
export const starterOf = (kind: ProgramKind, lang: string, frame?: Frame) =>
  joinFrame(frame ?? frameOf(kind, lang));

/** Has this program been written yet, or is it still one of the starters? */
export function isStarter(kind: ProgramKind, code: string): boolean {
  const written = code.trim();
  if (written === "") return true;
  /*
   * Every starter this kind has ever had counts, which is what the keys beside
   * the kind's own hold: the validator once the format names its quantities,
   * and the shapes a starter had before it was changed. A starter is matched on
   * the part below the signature, since the validator's follows the format.
   */
  const shapes = Object.entries(FRAMES)
    .filter(([key]) => key.startsWith(kind))
    .flatMap(([, byLang]) => Object.values(byLang));
  return shapes.some((f) => {
    const below = `${f.body}\n${f.tail}`.trim();
    return below !== "" && written.endsWith(below);
  });
}

/** Code stored as a bare body, from before the signature was the setter's to edit. */
export function reframe(kind: ProgramKind, lang: string, code: string): string {
  if (code.trim() === "") return starterOf(kind, lang);
  const lines = code.replace(/\r\n/g, "\n").split("\n");
  // a body is indented throughout; anything starting in the first column is
  // already a function, or a whole file someone pasted, and is left alone
  if (lines.some((l) => l.trim() !== "" && !/^\s/.test(l))) return code;
  const f = frameOf(kind, lang);
  return [f.head, code, f.tail].filter((s) => s !== "").join("\n");
}

export const toolkitOf = (kind: ProgramKind, lang: string): Recipe[] =>
  TOOLKITS[kind]?.[lang] ?? [];

export type CheckerKind = Checker["kind"];
export type FieldKind = "ints" | "array" | "sized" | "matrix" | "string" | "blank" | "repeat";
export type Origin = "manual" | "script";
export type TabId = string;

const labelOf = (list: Named[], id: string) => list.find((x) => x.id === id)?.label ?? id;
const hintOf = (list: Named[], id: string) => list.find((x) => x.id === id)?.hint ?? "";

const descOf = (list: Named[], id: string) =>
  (list.find((x) => x.id === id) as { desc?: string } | undefined)?.desc ?? "";

export const fieldLabel = (kind: string) => labelOf(FIELDS, kind);
export const fieldHint = (kind: string) => hintOf(FIELDS, kind);
export const fieldDesc = (kind: string) => descOf(FIELDS, kind);

export const proseLabel = (mode: string) => labelOf(PROSE, mode);
export const originLabel = (origin: string) => labelOf(ORIGINS, origin);
export const builtinById = (id: string) => BUILTINS.find((b) => b.id === id) ?? BUILTINS[0];

/** How the problem page says a submitted answer will be compared. */
export const checkerLabel = (c: Checker) =>
  c.kind === "float" ? `${labelOf(CHECKERS, c.kind)} (${c.eps})` : labelOf(CHECKERS, c.kind);

export const alphabetChars = (id: string) =>
  ALPHABETS.find((a) => a.id === id)?.chars ?? ALPHABETS[0].chars;

/* ------------------------------------------------------------------ model */

/** One declared range, e.g. `n` from 1 to 200000. */
export type Bound = {
  id: string;
  name: string;
  /** typed, not parsed, so a half-written `-` is not rewritten under the cursor */
  lo: string;
  hi: string;
  /** what the quantity is — the words that go into the statement's line */
  note: string;
};

/** `the sum of n over all test cases does not exceed 2·10^5`. */
export type SumRule = { id: string; over: string; limit: string };

/** A promise no range can make — a permutation, a palindrome, a tree. Enforced by the validator. */
export type Fact = { id: string; text: string };

/**
 * One line — or block of lines — of the input file. A flat record rather than a
 * union: `kind` says which members mean anything, and the rest are kept so
 * switching kind back does not lose what was typed.
 */
export type Field = {
  id: string;
  kind: FieldKind;
  /** `ints`: the names on the line, whitespace separated */
  names: string;
  /**
   * how many values (`array`), rows (`matrix`), characters (`string`), test
   * cases (`repeat`). A `sized` line carries its own count, and this names it.
   */
  count: string;
  /** `matrix`: the quantity giving the width */
  cols: string;
  /** `array`, `sized`, `matrix`: the range every element obeys */
  of: string;
  /** `string`: which alphabet the token is drawn from */
  alphabet: string;
};

export type Test = {
  id: string;
  /** `manual` is the file typed below; `script` is the program that prints it */
  origin: Origin;
  /** a sample is printed in the statement as a worked example, and run like any other */
  sample: boolean;
  input: string;
  /** where the expected answer comes from: the reference solution, or typed here */
  answer: "solution" | "custom";
  /** the answer a correct solution prints, where the setter knows it */
  expected: string;
  note: string;
  /** `script`: the language its program is written in, and the program */
  lang: string;
  code: string;
  /** `script`: the file the last run printed, empty until it is run */
  generated: string;
};

export const newId = () => Math.random().toString(36).slice(2, 9);

export const EMPTY_BOUND: Omit<Bound, "id"> = {
  name: "",
  lo: "1",
  hi: "",
  note: "",
};

export const EMPTY_FIELD: Omit<Field, "id"> = {
  kind: "ints",
  names: "",
  count: "",
  cols: "",
  of: "",
  alphabet: "lower",
};

export const EMPTY_TEST: Omit<Test, "id"> = {
  origin: "manual",
  sample: false,
  input: "",
  answer: "solution",
  expected: "",
  note: "",
  lang: "cpp20",
  code: "",
  generated: "",
};

export const bound = (b: Partial<Bound> = {}): Bound => ({
  id: newId(),
  ...EMPTY_BOUND,
  ...b,
});
export const field = (f: Partial<Field> = {}): Field => ({
  id: newId(),
  ...EMPTY_FIELD,
  ...f,
});
export const test = (t: Partial<Test> = {}): Test => ({
  id: newId(),
  ...EMPTY_TEST,
  ...t,
});
export const sumRule = (s: Partial<SumRule> = {}): SumRule => ({
  id: newId(),
  over: "",
  limit: "",
  ...s,
});
export const fact = (f: Partial<Fact> = {}): Fact => ({
  id: newId(),
  text: "",
  ...f,
});

/* --------------------------------------------------------------- notation */

const POWERS = ["", "10", "10^2", "10^3", "10^4", "10^5", "10^6", "10^7", "10^8", "10^9"];

/** `200000` -> `2·10^5`. Only exact round numbers; anything else stays as typed. */
export function notate(raw: string): string {
  const n = Number(raw);
  if (!Number.isFinite(n) || Math.abs(n) < 1000) return raw.trim();
  const sign = n < 0 ? "-" : "";
  const abs = Math.abs(n);
  for (let k = POWERS.length - 1; k >= 3; k--) {
    const p = 10 ** k;
    if (abs % p === 0) {
      const m = abs / p;
      if (m < 10) return `${sign}${m === 1 ? "" : `${m}·`}${POWERS[k]}`;
    }
  }
  return raw.trim();
}

/** `a[i]` in a box sets as `a_i`; `a[i][j]` as `a_{i,j}`. */
export const mathName = (name: string) => {
  const indices = [...name.matchAll(/\[([^\]]*)\]/g)].map((m) => m[1].trim()).filter(Boolean);
  const base = name.replace(/\[[^\]]*\]/g, "").trim();
  if (indices.length === 0) return base;
  const sub = indices.join(",");
  return `${base}_${sub.length === 1 ? sub : `{${sub}}`}`;
};

/** The one line a range prints in the statement. */
export const boundLine = (b: Bound) =>
  `${notate(b.lo)} ≤ ${mathName(b.name.trim())} ≤ ${notate(b.hi)}`;

/* LaTeX, so the words set upright and the quantity italic */
export const sumLine = (s: SumRule) =>
  `\\text{the sum of } ${mathName(s.over.trim()) || "…"} \\text{ over all test cases does not exceed } ${notate(s.limit)}`;

/** The ranges, the sums and the stated facts, as the statement prints them. */
export const constraintLines = (bounds: Bound[], sums: SumRule[] = [], facts: Fact[] = []) => [
  ...bounds
    .filter((b) => b.name.trim() !== "")
    .map((b) => (b.note.trim() ? `${boundLine(b)} — ${b.note.trim()}` : boundLine(b))),
  ...sums.filter((s) => s.over.trim() !== "" && s.limit.trim() !== "").map(sumLine),
  ...facts.map((f) => f.text.trim()).filter(Boolean),
];

/* -------------------------------------------------------------- verifying */

/** One thing wrong, said as the thing to do about it. */
export type Issue = { where: string; text: string };

const INT = /^-?\d+$/;

/**
 * A bound as a setter types it. `1e5` and `2E9` are how a limit is written when
 * you are copying it out of a statement, and they name whole numbers — so they
 * are read as such here. A token inside a test file is still plain digits: a
 * judge reading one with `%d` would not accept an exponent.
 */
const TYPED = /^-?(?:\d+|\d+(?:\.\d+)?[eE]\+?\d+)$/;

/** The whole number a setter typed, or null when it is not one. */
export const whole = (raw: string): number | null => {
  const v = raw.trim();
  if (!TYPED.test(v)) return null;
  const n = Number(v);
  return Number.isInteger(n) ? n : null;
};
/** A quantity's name: `n`, or `a[i]` / `a[i][j]` for any element. */
const NAME = /^[A-Za-z][A-Za-z0-9_]{0,15}(\[[A-Za-z][A-Za-z0-9_]{0,7}\]){0,2}$/;

/** 2^63 − 1: past this a judge's own arithmetic stops being trustworthy. */
const LIMIT = 9223372036854775807;

/** The constraint verifier: bounds impossible to satisfy, ambiguous, or unsafe to generate from. */
export function verifyBounds(bounds: Bound[]): Issue[] {
  const out: Issue[] = [];
  const seen = new Map<string, number>();

  bounds.forEach((b, i) => {
    const where = b.name.trim() || `range ${i + 1}`;
    const name = b.name.trim();

    if (name === "") out.push({ where, text: "give the quantity a name" });
    else if (!NAME.test(name))
      out.push({
        where,
        text: "a letter, then letters, digits or _ — with [i] for an element",
      });
    else if (seen.has(name))
      out.push({
        where,
        text: `already declared as range ${(seen.get(name) ?? 0) + 1}`,
      });
    else seen.set(name, i);

    if (b.lo.trim() === "") out.push({ where, text: "type a lower bound" });
    else if (whole(b.lo) === null)
      out.push({ where, text: "the lower bound is not a whole number" });

    if (b.hi.trim() === "") out.push({ where, text: "type an upper bound" });
    else if (whole(b.hi) === null)
      out.push({ where, text: "the upper bound is not a whole number" });

    const lo = whole(b.lo);
    const hi = whole(b.hi);
    if (lo !== null && hi !== null) {
      if (lo > hi) out.push({ where, text: "the lower bound is above the upper one" });
      if (Math.abs(lo) > LIMIT || Math.abs(hi) > LIMIT)
        out.push({ where, text: "outside signed 64-bit range" });
    }
  });

  return out;
}

/** Bounds that parsed cleanly, by name — what the format and generator read. */
export function boundMap(bounds: Bound[]): Map<string, { lo: number; hi: number }> {
  const map = new Map<string, { lo: number; hi: number }>();
  bounds.forEach((b) => {
    const name = b.name.trim();
    const lo = whole(b.lo);
    const hi = whole(b.hi);
    if (name && lo !== null && hi !== null && !map.has(name)) map.set(name, { lo, hi });
  });
  return map;
}

const nameList = (raw: string) => raw.trim().split(/\s+/).filter(Boolean);

/** Where the per-test block starts, or -1 when the file holds one test. */
export const repeatAt = (format: Field[]) => format.findIndex((f) => f.kind === "repeat");

/** Every quantity a field reads, which is what a format line is mapped to. */
export function fieldNames(f: Field): string[] {
  if (f.kind === "ints") return nameList(f.names);
  if (f.kind === "array" || f.kind === "sized" || f.kind === "string")
    return [f.count, f.of].map((x) => x.trim()).filter(Boolean);
  if (f.kind === "matrix") return [f.count, f.cols, f.of].map((x) => x.trim()).filter(Boolean);
  if (f.kind === "repeat") return [f.count.trim()].filter(Boolean);
  return [];
}

/** The format verifier. A format naming an undeclared quantity cannot be validated. */
export function verifyFormat(format: Field[], bounds: Bound[]): Issue[] {
  const out: Issue[] = [];
  /* a half-typed range is the constraints tab's business; reporting it twice sends the setter to the wrong tab */
  const declared = new Set(bounds.map((b) => b.name.trim()).filter(Boolean));
  const known = new Set<string>();

  /** `defines`: reading a string settles its length, so the quantity may first appear there */
  const needs = (where: string, raw: string, what: string, defines = false) => {
    // a `sized` line reads its own count, so the quantity is settled by the line
    const v = raw.trim();
    if (v === "") return out.push({ where, text: `say which quantity gives the ${what}` });
    if (INT.test(v)) return;
    if (!declared.has(v)) out.push({ where, text: `${v} is not declared in the constraints` });
    else if (defines) known.add(v);
    else if (!known.has(v))
      out.push({
        where,
        text: `${v} is read after it is used — move that line up`,
      });
  };

  const repeats = format.filter((f) => f.kind === "repeat").length;
  if (repeats > 1)
    out.push({
      where: "format",
      text: "only one line may start the repeated block",
    });
  if (repeats === 1 && repeatAt(format) === format.length - 1)
    out.push({
      where: "format",
      text: "the repeated block is empty — add the lines it repeats",
    });

  format.forEach((f, i) => {
    const where = `line ${i + 1}`;

    if (f.kind === "ints") {
      const names = nameList(f.names);
      if (names.length === 0) out.push({ where, text: "name at least one integer on the line" });
      names.forEach((n) => {
        if (!declared.has(n)) out.push({ where, text: `${n} is not declared in the constraints` });
        else if (known.has(n) && i < repeatAt(format))
          out.push({ where, text: `${n} is read twice` });
        else known.add(n);
      });
    }

    if (f.kind === "repeat") needs(where, f.count, "number of test cases");

    if (f.kind === "array" || f.kind === "matrix" || f.kind === "string" || f.kind === "sized")
      needs(
        where,
        f.count,
        f.kind === "matrix" ? "number of rows" : "length",
        f.kind === "string" || f.kind === "sized",
      );

    if (f.kind === "matrix") needs(where, f.cols, "width");

    if (f.kind === "array" || f.kind === "matrix" || f.kind === "sized") {
      const of = f.of.trim();
      if (of === "") out.push({ where, text: "say which range the elements obey" });
      else if (!declared.has(of))
        out.push({ where, text: `${of} is not declared in the constraints` });
    }

    if (f.kind === "string" && !ALPHABETS.some((a) => a.id === f.alphabet))
      out.push({ where, text: "choose an alphabet" });
  });

  return out;
}

/** The sum verifier. A sum means something only when the file holds several tests. */
export function verifySums(sums: SumRule[], bounds: Bound[]): Issue[] {
  const out: Issue[] = [];
  const declared = new Set(bounds.map((b) => b.name.trim()).filter(Boolean));

  sums.forEach((s, i) => {
    const where = s.over.trim() ? `sum of ${s.over.trim()}` : `sum ${i + 1}`;
    const over = s.over.trim();

    if (over === "") out.push({ where, text: "say which quantity is being summed" });
    else if (!declared.has(over)) out.push({ where, text: `${over} is not declared as a range` });

    if (s.limit.trim() === "") out.push({ where, text: "type the limit the sum may not exceed" });
    else if (whole(s.limit) === null) out.push({ where, text: "the limit is not a whole number" });
  });

  return out;
}

/** A stated fact has to say something; an empty one prints as a blank line. */
export function verifyFacts(facts: Fact[]): Issue[] {
  return facts
    .filter((f) => f.text.trim() === "")
    .map((_, i) => ({
      where: `fact ${i + 1}`,
      text: "write it out, or remove the row",
    }));
}

/* ------------------------------------------------------------ signatures */

/** How a language writes a validator's parameters. */
type Types = { int: string; ints: string; grid: string; text: string };

const TYPES: Record<string, Types> = {
  cpp20: {
    int: "long long ",
    ints: "vector<long long> ",
    grid: "vector<vector<long long>> ",
    text: "string ",
  },
  java17: { int: "long ", ints: "long[] ", grid: "long[][] ", text: "String " },
  rust: { int: "i64", ints: "&[i64]", grid: "&[Vec<i64>]", text: "&str" },
  python3: { int: "", ints: "", grid: "", text: "" },
};

/** `a[i]` and `a[i][j]` both name the array `a`; `n` names itself. */
const baseName = (raw: string) => raw.replace(/\[[^\]]*\]/g, "").trim();

/** A name a program can carry: what was declared, with anything else dropped. */
const varName = (raw: string, fallback: string) => {
  const base = baseName(raw).replace(/[^A-Za-z0-9_]/g, "");
  return /^[A-Za-z_]/.test(base) ? base : fallback;
};

/** One parameter: what it is called, and which of the four shapes it has. */
type Param = { name: string; of: keyof Types };

/** What one format line hands a validator: `n` and `a`, not a file to parse again. */
function fieldParams(f: Field): Param[] {
  switch (f.kind) {
    case "ints":
      return nameList(f.names).map((n) => ({
        name: varName(n, "x"),
        of: "int" as const,
      }));
    case "array":
      return [{ name: varName(f.of, "a"), of: "ints" }];
    case "sized":
      return [
        ...(baseName(f.count) ? [{ name: varName(f.count, "k"), of: "int" as const }] : []),
        { name: varName(f.of, "a"), of: "ints" },
      ];
    case "matrix":
      return [{ name: varName(f.of, "a"), of: "grid" }];
    case "string":
      return [{ name: varName(f.of, "s") || "s", of: "text" }];
    default:
      return [];
  }
}

/**
 * A validator's parameters, and whether it runs once per file or once per test
 * case. A file that repeats a block is handed one case at a time.
 */
export function validatorParams(format: Field[]): {
  params: Param[];
  perCase: boolean;
} {
  const start = repeatAt(format);
  const lines = start === -1 ? format : format.slice(start + 1);
  const params = lines.flatMap(fieldParams);
  // names repeat across the block of a multi-case file; the first one wins
  const seen = new Set<string>();
  return {
    params: params.filter((p) => (seen.has(p.name) ? false : (seen.add(p.name), true))),
    perCase: start !== -1,
  };
}

/** `long long n, vector<long long> a` — the parameter list, as it is written. */
const paramList = (params: Param[], lang: string) => {
  const t = TYPES[lang] ?? TYPES.cpp20;
  if (lang === "rust") return params.map((p) => `${p.name}: ${t[p.of]}`).join(", ");
  if (lang === "python3") return params.map((p) => p.name).join(", ");
  return params.map((p) => `${t[p.of]}${p.name}`).join(", ");
};

/** The validator, framed by the format. With nothing declared, the whole file as lines. */
export function validatorFrame(lang: string, format: Field[]): Frame {
  const shipped = frameOf("validator", lang);
  const { params, perCase } = validatorParams(format);
  if (params.length === 0) return shipped;

  const name = perCase ? "validCase" : "valid";
  const args = paramList(params, lang);

  const head =
    lang === "python3"
      ? `def ${name}(${args}):`
      : lang === "rust"
        ? `fn ${name}(${args}) -> bool {`
        : lang === "java17"
          ? `boolean ${name}(${args}) {`
          : `bool ${name}(${args}) {`;

  return { ...(FRAMES.validatorTyped?.[lang] ?? shipped), head };
}

/** What the validator's contract says it is handed, in the setter's own names. */
export const validatorGets = (format: Field[]) => {
  const { params, perCase } = validatorParams(format);
  if (params.length === 0) return "the whole test file as lines — no format is declared";
  const names = params.map((p) => p.name).join(", ");
  return perCase ? `${names} — one test case at a time` : names;
};

/* -------------------------------------------------------------- validator */

export type Validation = { ok: true; note: string } | { ok: false; line: number; text: string };

const fail = (line: number, text: string): Validation => ({
  ok: false,
  line,
  text,
});

/** Does this file match the format, the ranges and the sums? Returns the first fault, with its line. */
export function validate(
  input: string,
  format: Field[],
  bounds: Bound[],
  sums: SumRule[] = [],
): Validation {
  // the format is optional: with none declared there is nothing to read a test
  // against, and saying so is better than calling every file valid
  if (format.length === 0)
    return {
      ok: true,
      note: "no input format declared — nothing to check this against",
    };

  const declared = boundMap(bounds);
  const lines = input.replace(/\r\n/g, "\n").replace(/\n+$/, "").split("\n");
  const values = new Map<string, number>();
  const totals = new Map<string, number>();
  let at = 0;

  /** A count is either a literal, or a quantity read earlier in the file. */
  const resolve = (raw: string): number | null => {
    const v = raw.trim();
    if (INT.test(v)) return Number(v);
    return values.get(v) ?? null;
  };

  const readInt = (
    token: string,
    lineNo: number,
    boundName: string,
    what: string,
  ): Validation | number => {
    if (!INT.test(token)) return fail(lineNo, `${what} is not a whole number: “${token}”`);
    const n = Number(token);
    const b = declared.get(boundName);
    if (b && (n < b.lo || n > b.hi))
      return fail(lineNo, `${what} is ${n}, outside ${b.lo} ≤ ${boundName} ≤ ${b.hi}`);
    return n;
  };

  /** One field of the format, read at the cursor. Returns a failure or nothing. */
  const readField = (f: Field): Validation | null => {
    const lineNo = at + 1;
    const line = lines[at];

    if (line === undefined && f.kind !== "matrix")
      return fail(lineNo, `the file ends before this ${fieldLabel(f.kind)} line`);

    if (f.kind === "blank") {
      if ((line ?? "").trim() !== "") return fail(lineNo, "expected a blank line");
      at += 1;
      return null;
    }

    if (f.kind === "ints") {
      const names = nameList(f.names);
      const tokens = (line ?? "").trim().split(/\s+/).filter(Boolean);
      if (tokens.length !== names.length)
        return fail(lineNo, `expected ${names.length} integers, found ${tokens.length}`);
      for (let i = 0; i < names.length; i++) {
        const got = readInt(tokens[i], lineNo, names[i], names[i]);
        if (typeof got !== "number") return got;
        values.set(names[i], got);
        totals.set(names[i], (totals.get(names[i]) ?? 0) + got);
      }
      at += 1;
      return null;
    }

    if (f.kind === "sized") {
      const tokens = (line ?? "").trim().split(/\s+/).filter(Boolean);
      const name = f.count.trim();
      const got = readInt(tokens[0] ?? "", lineNo, name, name || "the count");
      if (typeof got !== "number") return got;
      if (tokens.length - 1 !== got)
        return fail(lineNo, `the line says ${got} values and holds ${tokens.length - 1}`);
      for (const t of tokens.slice(1)) {
        const el = readInt(t, lineNo, f.of.trim(), "an element");
        if (typeof el !== "number") return el;
      }
      if (name) {
        values.set(name, got);
        totals.set(name, (totals.get(name) ?? 0) + got);
      }
      at += 1;
      return null;
    }

    if (f.kind === "string") {
      const token = (line ?? "").trim();
      const chars = alphabetChars(f.alphabet);
      if (token === "") return fail(lineNo, "expected a string, found a blank line");
      if (/\s/.test(token)) return fail(lineNo, "expected one token, found several");
      const bad = [...token].find((c) => !chars.includes(c));
      if (bad !== undefined)
        return fail(lineNo, `“${bad}” is outside the alphabet ${chars.slice(0, 12)}…`);
      const want = resolve(f.count);
      const b = declared.get(f.count.trim());
      if (want !== null && token.length !== want)
        return fail(lineNo, `the string is ${token.length} long, and ${f.count} is ${want}`);
      if (want === null && b && (token.length < b.lo || token.length > b.hi))
        return fail(lineNo, `the string is ${token.length} long, outside ${b.lo}…${b.hi}`);
      if (want === null && b) {
        values.set(f.count.trim(), token.length);
        totals.set(f.count.trim(), (totals.get(f.count.trim()) ?? 0) + token.length);
      }
      at += 1;
      return null;
    }

    // array and matrix both read `rows` lines of `cols` integers
    const rows = f.kind === "matrix" ? resolve(f.count) : 1;
    const cols = f.kind === "matrix" ? resolve(f.cols) : resolve(f.count);
    if (rows === null) return fail(lineNo, `${f.count} has not been read yet`);
    if (cols === null)
      return fail(lineNo, `${f.kind === "matrix" ? f.cols : f.count} has not been read yet`);

    for (let r = 0; r < rows; r++) {
      const no = at + 1;
      const row = lines[at];
      if (row === undefined) return fail(no, `the file ends after ${r} of ${rows} lines`);
      const tokens = row.trim().split(/\s+/).filter(Boolean);
      if (tokens.length !== cols)
        return fail(no, `expected ${cols} integers, found ${tokens.length}`);
      for (const t of tokens) {
        const got = readInt(t, no, f.of.trim(), "an element");
        if (typeof got !== "number") return got;
      }
      at += 1;
    }
    return null;
  };

  const start = repeatAt(format);
  const prefix = start === -1 ? format : format.slice(0, start);
  const block = start === -1 ? [] : format.slice(start + 1);

  for (const f of prefix) {
    const bad = readField(f);
    if (bad) return bad;
  }

  let cases = 1;
  if (start !== -1) {
    const t = resolve(format[start].count);
    if (t === null) return fail(at + 1, `${format[start].count} has not been read yet`);
    cases = t;
    for (let c = 0; c < cases; c++) {
      for (const f of block) {
        const bad = readField(f);
        if (bad) return bad;
      }
    }
  }

  const extra = lines.slice(at).find((l) => l.trim() !== "");
  if (extra !== undefined)
    return fail(at + 1, "there is content after the last line of the format");

  for (const s of sums) {
    const over = s.over.trim();
    const limit = whole(s.limit);
    if (!over || limit === null) continue;
    const total = totals.get(over) ?? 0;
    if (total > limit)
      return fail(
        at,
        `the ${over} of every test case adds up to ${total}, over the limit of ${s.limit}`,
      );
  }

  const note =
    start === -1
      ? `${at} line${at === 1 ? "" : "s"}`
      : `${cases} test case${cases === 1 ? "" : "s"} over ${at} lines`;

  return { ok: true, note };
}

/* ---------------------------------------------------------------- preview */

/** One line of the schematic input file, and whether it sits in the block. */
export type PreviewLine = { text: string; inBlock?: boolean; note?: string };

/** `a[i]` -> `a[3]`, `a[i][j]` -> `a[2][3]`, `x` -> `x`. */
const indexed = (name: string, ...index: string[]) => {
  const base = name.replace(/\[[^\]]*\]/g, "").trim() || name.trim();
  const depth = (name.match(/\[/g) ?? []).length;
  return depth === 0
    ? base
    : base +
        index
          .slice(0, depth)
          .map((i) => `[${i}]`)
          .join("");
};

const runOf = (of: string, count: string) =>
  `${indexed(of, "1", "1")} ${indexed(of, "2", "1")} … ${indexed(of, count || "n", "1")}`;

/** The shape of a file of this format — names and ellipses, nothing drawn at random. */
export function formatPreview(format: Field[]): PreviewLine[] {
  const out: PreviewLine[] = [];
  const start = repeatAt(format);

  format.forEach((f, i) => {
    const inBlock = start !== -1 && i > start;
    const push = (text: string, note?: string) => out.push({ text, inBlock, note });

    switch (f.kind) {
      case "repeat":
        out.push({
          text: f.count.trim() || "t",
          note: `and then everything below, ${f.count.trim() || "t"} times over`,
        });
        break;
      case "ints":
        push(f.names.trim() || "…");
        break;
      case "array":
        push(runOf(f.of.trim() || "a[i]", f.count.trim()));
        break;
      case "sized":
        push(`${f.count.trim() || "k"} ${runOf(f.of.trim() || "a[i]", f.count.trim() || "k")}`);
        break;
      case "matrix": {
        const of = f.of.trim() || "a[i][j]";
        const rows = f.count.trim() || "n";
        const cols = f.cols.trim() || "m";
        push(`${indexed(of, "1", "1")} … ${indexed(of, "1", cols)}`);
        push("⋮");
        push(`${indexed(of, rows, "1")} … ${indexed(of, rows, cols)}`);
        break;
      }
      case "string":
        push("s", `${alphabetChars(f.alphabet).slice(0, 5)}…, ${f.count.trim() || "n"} long`);
        break;
      case "blank":
        push("");
        break;
    }
  });

  return out;
}

/* -------------------------------------------------------------- stand-in */

/** A small deterministic source: the same seed always draws the same file. */
function source(seed: number) {
  let s = seed >>> 0;
  return (lo: number, hi: number) => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    const r = ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    return hi <= lo ? lo : lo + Math.floor(r * (hi - lo + 1));
  };
}

/** How many values a stand-in draws, however large the declared count is. */
const STAND_IN = { count: 6, value: 1000, cases: 2 };

/**
 * A file of this format, drawn inside the declared ranges. It stands in for
 * what a test script prints until a judge is there to run the script itself,
 * so it is deliberately small: the shape is real, the size is not.
 */
export function standIn(format: Field[], bounds: Bound[], seed = 1): string {
  const range = boundMap(bounds);
  const rnd = source(seed);
  const counts = new Set(
    format.flatMap((f) => [f.count.trim(), f.cols.trim()]).filter((n) => n !== ""),
  );
  const repeats = new Set(
    format.filter((f) => f.kind === "repeat").map((f) => f.count.trim()),
  );
  const drawn = new Map<string, number>();

  /** A quantity, drawn once and remembered, so a count and its line agree. */
  const value = (name: string): number => {
    const key = name.trim();
    const held = drawn.get(key);
    if (held !== undefined) return held;
    const literal = whole(key);
    const b = range.get(key) ?? { lo: 1, hi: 9 };
    const ceiling = repeats.has(key)
      ? b.lo + STAND_IN.cases - 1
      : counts.has(key)
        ? b.lo + STAND_IN.count - 1
        : STAND_IN.value;
    const n = literal ?? rnd(b.lo, Math.min(b.hi, ceiling));
    drawn.set(key, n);
    return n;
  };

  /** An element's range, which is named rather than drawn once. */
  const element = (name: string) => range.get(name.trim()) ?? { lo: 1, hi: 9 };

  const run = (of: string, n: number) => {
    const b = element(of);
    return Array.from({ length: n }, () => rnd(b.lo, Math.min(b.hi, STAND_IN.value))).join(" ");
  };

  const lineFor = (f: Field): string[] => {
    switch (f.kind) {
      case "ints":
        return [nameList(f.names).map(value).join(" ")];
      case "array":
        return [run(f.of || "a[i]", value(f.count || "n"))];
      case "sized": {
        const n = value(f.count || "k");
        return [`${n} ${run(f.of || "a[i]", n)}`];
      }
      case "matrix": {
        const rows = value(f.count || "n");
        const cols = value(f.cols || "m");
        return Array.from({ length: rows }, () => run(f.of || "a[i][j]", cols));
      }
      case "string": {
        const chars = alphabetChars(f.alphabet);
        const n = value(f.count || "n");
        return [
          Array.from({ length: n }, () => chars[rnd(0, chars.length - 1)]).join(""),
        ];
      }
      case "blank":
        return [""];
      default:
        return [];
    }
  };

  const start = repeatAt(format);
  if (start === -1) return format.flatMap(lineFor).join("\n");

  /* the repeat line reads a quantity a line above it already printed, so the
     file gets no line of its own here — the count is whatever that line said */
  const block = format.slice(start + 1);
  const head = format.slice(0, start).flatMap(lineFor);
  const over = format[start].count.trim();
  const cases = whole(over) ?? drawn.get(over) ?? 1;

  /* each case draws its own quantities, but only the ones it prints: one the
     head printed is fixed for the whole file */
  const perCase = new Set(
    block.flatMap((f) => (f.kind === "ints" ? nameList(f.names) : [f.count.trim()])),
  );

  const body: string[] = [];
  for (let i = 0; i < cases; i++) {
    perCase.forEach((name) => drawn.delete(name));
    body.push(...block.flatMap(lineFor));
  }
  return [...head, ...body].join("\n");
}

/* ---------------------------------------------------------------- checker */

export type Comparison = { status: "ok" | "bad" | "unchecked"; text: string };

const tokens = (s: string) => s.trim().split(/\s+/).filter(Boolean);

/** The checker. `special` says a program decides it, so nothing here guesses on its behalf. */
export function compare(expected: string, actual: string, checker: Checker): Comparison {
  if (checker.kind === "special")
    return {
      status: "unchecked",
      text: "your checker has the last word on this one",
    };

  if (checker.kind === "exact")
    return expected === actual
      ? { status: "ok", text: "identical, byte for byte" }
      : { status: "bad", text: "differs from the expected output" };

  const a = tokens(expected);
  const b = tokens(actual);
  if (a.length !== b.length)
    return {
      status: "bad",
      text: `expected ${a.length} tokens, found ${b.length}`,
    };

  const eps = checker.kind === "float" ? Number(checker.eps) : 0;

  for (let i = 0; i < a.length; i++) {
    if (a[i] === b[i] || a[i].toLowerCase() === b[i].toLowerCase()) continue;
    if (checker.kind === "float") {
      const x = Number(a[i]);
      const y = Number(b[i]);
      if (Number.isFinite(x) && Number.isFinite(y)) {
        const off = Math.abs(x - y);
        if (off <= eps || off <= eps * Math.abs(x)) continue;
        return {
          status: "bad",
          text: `token ${i + 1} is off by ${off.toPrecision(3)}`,
        };
      }
    }
    return {
      status: "bad",
      text: `token ${i + 1}: expected “${a[i]}”, found “${b[i]}”`,
    };
  }

  return {
    status: "ok",
    text: checker.kind === "float" ? `every number within ${checker.eps}` : "every token matches",
  };
}

/** What the row of a test says about itself before anything is run. */
export const testSize = (input: string) => {
  const lines = input.replace(/\n+$/, "").split("\n").length;
  return `${lines} line${lines === 1 ? "" : "s"} · ${input.length} B`;
};
