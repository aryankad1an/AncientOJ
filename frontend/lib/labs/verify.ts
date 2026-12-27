/** The format verifier: what is wrong with the declared input format, said as what to do. */
import type { Bound, Field } from "./model";
import { INT, nameList, repeatAt } from "./quantities";
import { ALPHABETS } from "./vocab";

/** One thing wrong, said as the thing to do about it. */
export type Issue = { where: string; text: string };

/** The format verifier. A format naming an undeclared quantity cannot be validated. */
export function verifyFormat(format: Field[], bounds: Bound[]): Issue[] {
  const out: Issue[] = [];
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
