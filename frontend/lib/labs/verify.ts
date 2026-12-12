// TBD in other phases: Labs. No page uses this yet; it is kept for when the section is built.
/** The verifiers: what is wrong with the ranges, the format, the sums and the facts, said as what to do. */
import type { Bound, Fact, Field, SumRule } from "./model";
import { INT, nameList, repeatAt, whole } from "./quantities";
import { ALPHABETS } from "./vocab";

/** One thing wrong, said as the thing to do about it. */
export type Issue = { where: string; text: string };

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
