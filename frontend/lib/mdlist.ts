/**
 * Tab and Shift+Tab. In a list an item goes in under the one above it, or back
 * out, and what is under it goes along. Anywhere else they indent, as in the code editor.
 */
import { shiftLines } from "./lineops";
import { lineKinds } from "./mdlines";
import { DEEPEST, MARK, indentOf, levelsAt, listDepth } from "./markdown";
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
 * The run of items `old` with each at the level `want` gives it. Lines are left
 * as they were typed where that is where they stand already; one that is moved
 * lines up with the item beside it, or goes in past the marker of the one it is under.
 */
function relevel(old: string[], want: number[]) {
  const now = levelsOf(old);
  /** the last line there is at each level open so far */
  let open: string[] = [];
  let at = [0];
  return old.map((line, i) => {
    const d = want[i];
    let next = line;
    if (d !== now[i] || levelsAt(at, line).length - 1 !== d) {
      const pad = d === 0 ? 0 : open[d] !== undefined ? indentOf(open[d]) : open[d - 1] !== undefined ? inside(open[d - 1]) : 2;
      next = " ".repeat(pad) + line.trimStart();
    }
    at = levelsAt(at, next);
    open = open.slice(0, d);
    open[d] = next;
    return next;
  });
}

const levelsOf = (lines: string[]) => lines.map(listDepth());

/**
 * Moves the items from `start` to `end` one level in (`by` 1) or out (-1), and
 * what is under them along. It goes by the levels the page shows, not by the
 * spaces that make them: two items beside each other may be indented unalike.
 * Null where `start` is not on an item; an edit that changes nothing where no
 * item has further to go.
 */
export function nestItems(src: string, start: number, end: number, by: 1 | -1): Edit | null {
  const kinds = lineKinds(src);
  const lines = src.split("\n");
  const item = (i: number) => kinds[i] === "li" || kinds[i] === "ol";
  const row = (at: number) => src.slice(0, at).split("\n").length - 1;
  if (!item(row(start))) return null;

  let top = row(start);
  while (item(top - 1)) top--;
  let foot = row(start);
  while (item(foot + 1)) foot++;
  const old = lines.slice(top, foot + 1);
  const levels = levelsOf(old);
  const last = Math.min(row(end), foot) - top;

  // the first selected that can move, no deeper than one under the item above it; the rest go with it
  const free = (i: number) => (by < 0 ? levels[i] > 0 : levels[i] < DEEPEST - 1 && levels[i] <= (levels[i - 1] ?? 0));
  const from = row(start) - top;
  let first = from;
  while (first <= last && !(free(first) && (by < 0 || first === from || levels[first] < levels[from]))) first++;

  const want = [...levels];
  if (first <= last) {
    const least = Math.min(...levels.slice(first, last + 1));
    for (let i = first; i <= last || levels[i] > least; i++) want[i] = Math.min(DEEPEST - 1, Math.max(0, levels[i] + by));
  }
  const next = first <= last ? renumber(relevel(old, want)) : old;
  const why = first <= last ? undefined
    : by < 0 ? "already at the outermost level"
      : levels[from] === DEEPEST - 1 ? `lists go ${DEEPEST} levels deep`
        : from === 0 ? "no item above to go under" : "already under the item above";

  const head = lines.slice(0, top).join("\n").length + (top ? 1 : 0);
  const text = next.join("\n");
  /** An offset stays at its line's start, or by the same words, which are at its end: so many characters from it. */
  const moved = (at: number) => {
    const i = row(at) - top;
    if (i >= old.length) return at + text.length - old.join("\n").length;
    const start = (ls: string[]) => head + ls.slice(0, i).reduce((n, l) => n + l.length + 1, 0);
    return start(next) + (at === start(old) ? 0 : Math.max(0, next[i].length - (start(old) + old[i].length - at)));
  };
  return { from: head, to: head + old.join("\n").length, text, select: [moved(start), moved(end)], why };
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
  let why: string | undefined;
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
      why = e.why;
      text = text.slice(0, e.from) + e.text + text.slice(e.to);
      select = [at <= start ? e.select[0] : select[0], end <= foot ? e.select[1] : select[1] + grown];
    }
    at--;
  }
  return { from: 0, to: src.length, text, select, why };
}

const INDENT = "    ";

/** A line of nothing but an item's marker, before the space that makes it one. */
const BARE = /^\s*([-*+]|\d+[.)])$/;

/** Lines an indent leaves what they are. Before a heading's `#` or a quote's `>`, it would make them text. */
const SOFT = new Set(["p", "code", "math"]);
/** Why each other kind of line takes none. */
const HARD: Partial<Record<string, string>> = {
  quote: "an indent would undo the quote",
  table: "a table takes no indent",
  fence: "a block's edges take no indent",
};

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
  const hard = kinds.find((k) => !SOFT.has(k));
  const soft = !hard;
  const why = by < 0 ? "no indent to take off"
    : hard ? (HARD[hard] ?? "an indent would undo the heading") : "a blank line takes no indent";
  const still: Edit = { from: start, to: start, text: "", select: [start, end], why };
  if (by > 0 && start === end) {
    const before = src.slice(src.lastIndexOf("\n", start - 1) + 1, start);
    // a marker with nothing after it yet is made an item, as a space would make it
    if (kinds[0] === "p" && BARE.test(before)) return { from: start, to: start, text: " ", select: [start + 1, start + 1] };
    const opened = before.trim() !== "";
    return soft || opened ? { from: start, to: start, text: INDENT, select: [start + INDENT.length, start + INDENT.length] } : still;
  }
  const e = soft ? shiftLines(src, start, end, INDENT, by) : null;
  if (e) return e;
  return by > 0 || kinds[0] === "code" ? still : null;
}

/**
 * What Backspace does on either side of an item's marker, which it takes as one
 * thing: an item inside another comes out a level, and after the marker of one
 * with no level to come out of, the item is plain text again. Null anywhere else.
 */
export function untypeItem(src: string, at: number): Edit | null {
  const from = src.lastIndexOf("\n", at - 1) + 1;
  const line = src.slice(from).split("\n", 1)[0];
  const before = src.slice(from, at);
  const after = before === (MARK.number.exec(line) ?? MARK.bullet.exec(line))?.[0];
  if (!after && (before === "" || before.trim() !== "")) return null;
  const out = nestItems(src, at, at, -1);
  if (!out || out.text !== src.slice(out.from, out.to)) return out;
  return after ? { from, to: at, text: "", select: [from, from] } : null;
}

/** The source `start`…`end` selects, with the hidden indent of the item it starts on, for the clipboard. */
export function copied(src: string, start: number, end: number): string {
  const from = src.lastIndexOf("\n", start - 1) + 1;
  const line = src.slice(from, end);
  return line.includes("\n") && src.slice(from, start).trim() === "" ? line : src.slice(start, end);
}
