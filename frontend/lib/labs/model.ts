/** What a Labs project is made of — ranges, sums, facts, format lines, tests — and how each starts out. */

export type FieldKind = "ints" | "array" | "sized" | "matrix" | "string" | "blank" | "repeat";
export type Origin = "manual" | "script";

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
  /** `script`: what `rnd` starts from, in digits; empty, each test has one of its own */
  seed: string;
};

export const newId = () => Math.random().toString(36).slice(2, 9);

const EMPTY_BOUND: Omit<Bound, "id"> = {
  name: "",
  lo: "1",
  hi: "",
  note: "",
};

const EMPTY_FIELD: Omit<Field, "id"> = {
  kind: "ints",
  names: "",
  count: "",
  cols: "",
  of: "",
  alphabet: "lower",
};

const EMPTY_TEST: Omit<Test, "id"> = {
  origin: "manual",
  sample: false,
  input: "",
  answer: "solution",
  expected: "",
  note: "",
  lang: "cpp20",
  code: "",
  seed: "",
};

/** What a setter typed for a seed, as the service reads it: a number that fits in 64 bits. */
export const seedOf = (typed: string) => typed.replace(/\D/g, "").replace(/^0+(?=\d)/, "").slice(0, 18);

export const randomSeed = () => String(1 + Math.floor(Math.random() * 999_999));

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
