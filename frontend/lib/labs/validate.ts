// TBD in other phases: Labs. No page uses this yet; it is kept for when the section is built.
/** The input validator: does a test file match the format, the ranges and the sums? */
import type { Bound, Field, SumRule } from "./model";
import { INT, boundMap, nameList, repeatAt, whole } from "./quantities";
import { alphabetChars, fieldLabel } from "./vocab";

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
