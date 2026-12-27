/**
 * The dollars of a formula come in pairs. Typing one writes its partner after
 * the caret, a second one straight after it makes the pair display maths, and
 * typing a closing one steps over it. Backspace between two with nothing in
 * them takes both. Arithmetic on the source, as in `mdedit`.
 */
import { lineKinds } from "./mdlines";
import { MARK } from "./markdown";
import type { Edit } from "./surface/text";

/** The line `at` is on: its number, and its text either side of `at`. */
function lineAt(src: string, at: number) {
  const above = src.slice(0, at).split("\n");
  return { n: above.length - 1, before: above[above.length - 1], after: src.slice(at).split("\n", 1)[0] };
}

/** Whether a formula is open at the end of `text`: an odd number of dollars, not counting those in code. */
const opened = (text: string) => text.replace(/`[^`]*`/g, "").split("$").length % 2 === 0;

/** Whether the end of `text` is inside inline code. */
const inCode = (text: string) => text.split("`").length % 2 === 0;

/** What may stand after a caret where a pair is written. Before a word, a dollar is there to open it. */
const ROOM = /^([\s.,;:!?)\]}'"*_|-]|$)/;

/** What typing `$` at `at` does, or null when it is only a dollar. */
export function typeDollar(src: string, at: number): Edit | null {
  const { n, before, after } = lineAt(src, at);
  // code is as typed, and so is display maths up to the line that closes it
  const above = lineKinds(src.slice(0, at - before.length) + "x")[n];
  if (above === "code" || above === "math" || MARK.fence.test(before) || inCode(before)) return null;

  const step: Edit = { from: at, to: at, text: "", select: [at + 1, at + 1] };
  const pair: Edit = { ...step, text: "$$" };
  if (inEmptyPair(src, at) && before.trim() === "$" && after.trim() === "$") return pair;
  if (after.startsWith("$") && (opened(before) || (/^\s*\$\$/.test(before) && after.trim() === "$$"))) return step;
  return !opened(before) && ROOM.test(after) ? pair : null;
}

/** What Backspace at `at` does between two dollars with nothing in them, or null when it is not there. */
export function untypeDollar(src: string, at: number): Edit | null {
  const { before, after } = lineAt(src, at);
  if (!inEmptyPair(src, at) && !(before.trim() === "$$" && after.trim() === "$$")) return null;
  return { from: at - 1, to: at + 1, text: "", select: [at - 1, at - 1] };
}

/** Whether `at` is between the two dollars of a formula with nothing in it yet, and not in the `$$` of a display one. */
export function inEmptyPair(src: string, at: number): boolean {
  if (src[at - 1] !== "$" || src[at] !== "$") return false;
  const { n, before, after } = lineAt(src, at);
  if (!opened(before) || inCode(before) || MARK.mathLine.test(before + after)) return false;
  // the `$$` that opens a run closed further down
  if (before.trim() === "$" && src.slice(at + after.length).includes("$$")) return false;
  return !["code", "math", "fence"].includes(lineKinds(withoutPartner(src, at))[n]);
}

/**
 * The source as it reads while an empty pair is open at `at`: without the
 * partner. Two dollars that open a line are display maths, which one just
 * typed is not yet.
 */
export const withoutPartner = (src: string, at: number | null) =>
  at !== null && src[at - 1] === "$" && src[at] === "$" ? src.slice(0, at) + src.slice(at + 1) : src;
