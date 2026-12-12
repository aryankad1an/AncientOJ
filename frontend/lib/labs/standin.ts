// TBD in other phases: Labs. No page uses this yet; it is kept for when the section is built.
/** A small test file drawn inside the declared ranges, standing in until a judge runs the real script. */
import type { Bound, Field } from "./model";
import { boundMap, nameList, repeatAt, whole } from "./quantities";
import { alphabetChars } from "./vocab";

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
