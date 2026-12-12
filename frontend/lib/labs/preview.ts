// TBD in other phases: Labs. No page uses this yet; it is kept for when the section is built.
/** How a format and a test describe themselves before anything is run. */
import type { Field } from "./model";
import { baseName, repeatAt } from "./quantities";
import { alphabetChars } from "./vocab";

/* ---------------------------------------------------------------- preview */

/** One line of the schematic input file, and whether it sits in the block. */
type PreviewLine = { text: string; inBlock?: boolean; note?: string };

/** `a[i]` -> `a[3]`, `a[i][j]` -> `a[2][3]`, `x` -> `x`. */
const indexed = (name: string, ...index: string[]) => {
  const base = baseName(name) || name.trim();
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

/** What the row of a test says about itself before anything is run. */
export const testSize = (input: string) => {
  const lines = input.replace(/\n+$/, "").split("\n").length;
  return `${lines} line${lines === 1 ? "" : "s"} · ${input.length} B`;
};
