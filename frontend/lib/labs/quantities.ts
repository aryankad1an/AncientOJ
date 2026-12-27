/**
 * How Labs reads the quantities a format names: a number, a name, the block a
 * file repeats. Shared by the verifier, the validator, the program
 * frames and the stand-in. The index re-exports only what the UI reads too.
 */
import type { Field } from "./model";

export const INT = /^-?\d+$/;

export const MIN_INT = BigInt("-9223372036854775808");
export const MAX_INT = BigInt("9223372036854775807");

export const nameList = (raw: string) => raw.trim().split(/\s+/).filter(Boolean);

/** Where the per-test block starts, or -1 when the file holds one test. */
export const repeatAt = (format: Field[]) => format.findIndex((f) => f.kind === "repeat");

/** `a[i]` and `a[i][j]` both name the array `a`; `n` names itself. */
export const baseName = (raw: string) => raw.replace(/\[[^\]]*\]/g, "").trim();
