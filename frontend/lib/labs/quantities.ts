/**
 * How Labs reads the quantities a setter declares: a typed number, a name, the
 * block a file repeats. Shared by the verifier, the validator, the program
 * frames and the stand-in. The index re-exports only what the UI reads too.
 */
import type { Bound, Field } from "./model";

export const INT = /^-?\d+$/;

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

export const nameList = (raw: string) => raw.trim().split(/\s+/).filter(Boolean);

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

/** `a[i]` and `a[i][j]` both name the array `a`; `n` names itself. */
export const baseName = (raw: string) => raw.replace(/\[[^\]]*\]/g, "").trim();
