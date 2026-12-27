/**
 * Tab and Shift+Tab. In a list an item goes in under the one above it, or back
 * out, and what is under it goes along. Anywhere else they indent, as in the code editor.
 */
import { shiftLines } from "./lineops";
import { lineKinds } from "./mdlines";
import { MARK, indentOf, listDepth } from "./markdown";
import type { Edit } from "./surface/text";

/** How far in the item's text starts. An item under it starts there: past `- `, or past `10. `. */
const inside = (line: string) => indentOf(line) + (MARK.number.exec(line) ?? MARK.bullet.exec(line))![0].trim().length + 1;

/** Each numeral as the page will count it: an item that moved is numbered in the list it is in now. */
function renumber(lines: string[]) {
  const depth = listDepth();
  let counts: number[] = [];
  return lines.map((line) => {
    const d = depth(line);
    const n = MARK.number.test(line) ? (counts[d] ?? 0) + 1 : 0;
    counts = [...counts.slice(0, d), n];
    return n ? line.replace(/\d+/, String(n)) : line;
  });
}

/**
 * Moves the items from `start` to `end` one level in (`by` 1) or out (-1).
 * Null where `start` is not on an item; an edit that changes nothing where the
 * item has no further to go.
 */
export function nestItems(src: string, start: number, end: number, by: 1 | -1): Edit | null {
  const kinds = lineKinds(src);
  const lines = src.split("\n");
  const item = (i: number) => kinds[i] === "li" || kinds[i] === "ol";
  const row = (at: number) => src.slice(0, at).split("\n").length - 1;
  const first = row(start);
  if (!item(first)) return null;

  let top = first;
  while (item(top - 1)) top--;
  let foot = first;
  while (item(foot + 1)) foot++;

  const pads = lines.map(indentOf);
  let last = Math.min(row(end), foot);
  const least = Math.min(...pads.slice(first, last + 1));
  while (last < foot && pads[last + 1] > least) last++;

  // in, it goes under the nearest item above that is no deeper, or a level from the margin with none; out, it goes level with the one it is under
  let over = first - 1;
  while (over >= top && (by > 0 ? pads[over] > pads[first] : pads[over] >= pads[first])) over--;
  let shift = 0;
  if (by < 0) shift = (over < top ? 0 : pads[over]) - pads[first];
  else shift = Math.max(0, (over < top ? 2 : inside(lines[over])) - pads[first]);

  // the first of several may have no further to go where another has
  if (!shift) {
    const next = pads.findIndex((pad, i) => i > first && i <= last && (by > 0 ? pad < pads[first] : pad > 0));
    const e = next > 0 && nestItems(src, lines.slice(0, next).join("\n").length + 1, end, by);
    if (e) return { ...e, select: [start, e.select[1]] };
  }

  const from = lines.slice(0, top).join("\n").length + (top ? 1 : 0);
  const old = lines.slice(top, foot + 1);
  const next = shift
    ? renumber(old.map((l, i) => (i + top < first || i + top > last ? l : " ".repeat(Math.max(0, pads[i + top] + shift)) + l.trimStart())))
    : old;

  const text = next.join("\n");
  /** An offset stays at its line's start, or by the same words, which are at its end: so many characters from it. */
  const moved = (at: number) => {
    const i = row(at) - top;
    if (i >= old.length) return at + text.length - old.join("\n").length;
    const start = (ls: string[]) => from + ls.slice(0, i).reduce((n, l) => n + l.length + 1, 0);
    return start(next) + (at === start(old) ? 0 : Math.max(0, next[i].length - (start(old) + old[i].length - at)));
  };
  return { from, to: from + old.join("\n").length, text, select: [moved(start), moved(end)] };
}

/** The first item of a list, with only blank lines between it and another list, goes in under that one's last. */
function joinAbove(src: string, start: number, end: number, { from }: Edit): Edit | null {
  const gap = /(?<=\n)([ \t]*\n)+$/.exec(src.slice(0, from))?.[0].length;
  if (!gap || src.slice(from, start).includes("\n")) return null;
  const e = nestItems(src.slice(0, from - gap) + src.slice(from), start - gap, end - gap, 1);
  // where the line above is no item, the list did not grow, and nothing moved
  return e && e.from < from - gap ? { ...e, to: e.to + gap } : null;
}

const ITEM = new Set(["li", "ol"]);

/** Moves the items of every list in the selection, and leaves what is between them. */
function nestAll(src: string, start: number, end: number, by: 1 | -1): Edit {
  const kinds = lineKinds(src);
  const lines = src.split("\n");
  let text = src;
  let select: [number, number] = [start, end];
  // from the last, so where the others are does not change
  let at = src.length;
  for (let i = lines.length - 1; i >= 0; i--) {
    const to = at;
    at -= lines[i].length;
    const from = Math.max(at, start);
    if (ITEM.has(kinds[i]) && to >= start && at <= end && (at <= start || !ITEM.has(kinds[i - 1]))) {
      let foot = to;
      for (let j = i + 1; ITEM.has(kinds[j]); j++) foot += lines[j].length + 1;
      const e = nestItems(text, from, Math.min(foot, end), by)!;
      const grown = e.text.length - (e.to - e.from);
      text = text.slice(0, e.from) + e.text + text.slice(e.to);
      select = [at <= start ? e.select[0] : select[0], end <= foot ? e.select[1] : select[1] + grown];
    }
    at--;
  }
  return { from: 0, to: src.length, text, select };
}

const INDENT = "    ";

/** Lines an indent leaves what they are. Before a heading's `#` or a quote's `>`, it would make them text. */
const SOFT = new Set(["p", "code", "math"]);

/**
 * What Tab (`by` 1) or Shift+Tab (-1) does to `start`…`end`: an edit, which
 * may change nothing, or null for Shift+Tab with no indent to take off, which
 * goes back to the control before.
 */
export function tabAt(src: string, start: number, end: number, by: 1 | -1): Edit | null {
  const row = (at: number) => src.slice(0, at).split("\n").length - 1;
  const kinds = lineKinds(src).slice(row(start), row(end) + 1);
  const lists = kinds.filter((k, i) => ITEM.has(k) && !ITEM.has(kinds[i - 1])).length;
  if (lists > 1 || (lists && !ITEM.has(kinds[0]))) return nestAll(src, start, end, by);
  const nested = nestItems(src, start, end, by);
  if (nested) return (by > 0 && joinAbove(src, start, end, nested)) || nested;
  const soft = kinds.every((k) => SOFT.has(k));
  const still: Edit = { from: start, to: start, text: "", select: [start, end] };
  if (by > 0 && start === end) {
    const opened = src.slice(src.lastIndexOf("\n", start - 1) + 1, start).trim() !== "";
    return soft || opened ? { ...still, text: INDENT, select: [start + INDENT.length, start + INDENT.length] } : still;
  }
  const e = soft ? shiftLines(src, start, end, INDENT, by) : null;
  if (e) return e;
  return by > 0 || kinds[0] === "code" ? still : null;
}

/** What Backspace does right before the marker of an item inside another: brings it out a level. Null anywhere else. */
export function untypeIndent(src: string, at: number): Edit | null {
  const before = src.slice(src.lastIndexOf("\n", at - 1) + 1, at);
  return before && before.trim() === "" ? nestItems(src, at, at, -1) : null;
}

/** The source `start`…`end` selects, with the hidden indent of the item it starts on, for the clipboard. */
export function copied(src: string, start: number, end: number): string {
  const from = src.lastIndexOf("\n", start - 1) + 1;
  const line = src.slice(from, end);
  return line.includes("\n") && src.slice(from, start).trim() === "" ? line : src.slice(start, end);
}
