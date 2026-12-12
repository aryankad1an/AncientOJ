// TBD in other phases: Labs. No page uses this yet; it is kept for when the section is built.
/** Ranges, sums and facts as the statement prints them. */
import type { Bound, Fact, SumRule } from "./model";
import { baseName } from "./quantities";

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
  `\\text{the sum of } ${mathName(s.over.trim()) || "…"} \\text{ over all test cases does not exceed } ${notate(s.limit)}`;

/** The ranges, the sums and the stated facts, as the statement prints them. */
export const constraintLines = (bounds: Bound[], sums: SumRule[] = [], facts: Fact[] = []) => [
  ...bounds
    .filter((b) => b.name.trim() !== "")
    .map((b) => (b.note.trim() ? `${boundLine(b)} — ${b.note.trim()}` : boundLine(b))),
  ...sums.filter((s) => s.over.trim() !== "" && s.limit.trim() !== "").map(sumLine),
  ...facts.map((f) => f.text.trim()).filter(Boolean),
];
