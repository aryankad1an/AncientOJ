/** Ranges, sums and facts as the statement prints them. */
import type { Bound, Fact, SumRule } from "./model";
import { baseName, whole } from "./quantities";

/* --------------------------------------------------------------- notation */

/** `200000` -> `2·10^5`, `1e18` -> `10^{18}`. Only exact round numbers; any other is set in full. */
export function notate(raw: string): string {
  const n = whole(raw);
  if (n === null) return raw.trim();
  const round = /^(-?)([1-9])(0{3,})$/.exec(String(n));
  if (!round) return String(n);
  const [, sign, digit, { length: k }] = round;
  return `${sign}${digit === "1" ? "" : `${digit}·`}10^${k < 10 ? k : `{${k}}`}`;
}

/** `a[i]` in a box sets as `a_i`; `a[i][j]` as `a_{i,j}`. */
const mathName = (name: string) => {
  const indices = [...name.matchAll(/\[([^\]]*)\]/g)].map((m) => m[1].trim()).filter(Boolean);
  const base = baseName(name);
  if (indices.length === 0) return base;
  const sub = indices.join(",");
  return `${base}_${sub.length === 1 ? sub : `{${sub}}`}`;
};

/** The one line a range prints in the statement. */
const boundLine = (b: Bound) =>
  `${notate(b.lo)} ≤ ${mathName(b.name.trim())} ≤ ${notate(b.hi)}`;

/* LaTeX, so the words set upright and the quantity italic */
const sumLine = (s: SumRule) =>
  `\\text{the sum of } ${mathName(s.over.trim())} \\text{ over all test cases does not exceed } ${notate(s.limit)}`;

/** The ranges, the sums and the stated facts, as the statement prints them. One left half typed is not printed. */
export const constraintLines = (bounds: Bound[], sums: SumRule[] = [], facts: Fact[] = []) => [
  ...bounds
    .filter((b) => b.name.trim() !== "" && whole(b.lo) !== null && whole(b.hi) !== null)
    .map((b) => (b.note.trim() ? `${boundLine(b)} — ${b.note.trim()}` : boundLine(b))),
  ...sums.filter((s) => s.over.trim() !== "" && whole(s.limit) !== null).map(sumLine),
  ...facts.map((f) => f.text.trim()).filter(Boolean),
];
