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
const TYPED = /^(-?\d+)(?:(?:\.(\d+))?[eE]\+?(\d+))?$/;
export const MIN_INT = BigInt("-9223372036854775808");
export const MAX_INT = BigInt("9223372036854775807");

/** The whole number a setter typed, or null when it is not one. */
export const whole = (raw: string): bigint | null => {
  const match = TYPED.exec(raw.trim());
  if (!match) return null;
  const [, integer, fraction = "", exponent = "0"] = match;
  const shift = Number(exponent);
  if (/[^0]/.test(fraction.slice(shift))) return null;
  const digits = (integer + fraction.slice(0, shift)).replace(/^-?0*/, "");
  if (!digits) return BigInt(0);
  const zeros = Math.max(0, shift - fraction.length);
  if (digits.length + zeros > 39) return null;
  const n = BigInt((integer.startsWith("-") ? "-" : "") + digits + "0".repeat(zeros));
  return BigInt.asIntN(128, n) === n ? n : null;
};

/** Bounds that parsed cleanly, by name — what the format and generator read. */
export function boundMap(bounds: Bound[]): Map<string, { lo: bigint; hi: bigint }> {
  const map = new Map<string, { lo: bigint; hi: bigint }>();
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
