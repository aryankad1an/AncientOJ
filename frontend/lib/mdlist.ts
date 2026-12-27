/**
 * Tab and Shift+Tab. In a list an item goes in under the one above it, or back
 * out, and what is under it goes along. Anywhere else they indent, as in the code editor.
 */
import { shiftLines } from "./lineops";
import { lineKinds, markerOf } from "./mdlines";
import { DEEPEST, MARK, indentOf, levelsAt, listDepth } from "./markdown";
import { applied, difference, lineEnd, lineStart, type Edit } from "./surface/text";

const ITEM = new Set<string>(["li", "ol"]);

/** How far in the item's text starts. An item under it starts there: past `- `, or past `10. `. */
const inside = (line: string) => indentOf(line) + (MARK.number.exec(line) ?? MARK.bullet.exec(line))![0].trim().length + 1;

/**
 * Lines with each numeral from the line `from` on one more than the
 * item before it in its list, which a line that is no item ends. The first of a
 * list is what `first` says, or, where it says nothing, as it is.
 */
export function renumber(lines: string[], from = 0, first: (line: number) => number | undefined = () => 1) {
  let depth = listDepth();
  let counts: number[] = [];
  return lines.map((line, i) => {
    const numbered = MARK.number.test(line);
    if (!numbered && !MARK.bullet.test(line)) {
      depth = listDepth();
      counts = [];
      return line;
    }
    const d = depth(line);
    const typed = numbered ? parseInt(line.trimStart()) : 0;
    const n = !numbered || i < from ? typed : counts[d] ? counts[d] + 1 : (first(i) ?? typed);
    counts = counts.slice(0, d);
    counts[d] = n;
    return n === typed ? line : line.replace(/\d+/, String(n));
  });
}

/**
 * An edit that adds, takes out or changes an item, with the numerals under it
 * counted on from there. What it wrote itself, and a list it did not touch,
 * stay as they are; a list it cut in two begins again at 1, as on the page.
 */
export function countedOn(src: string, e: Edit): Edit {
  const text = applied(src, e);
  const gone = src.slice(e.from, e.to);
  let same = 0;
  while (same < Math.min(gone.length, e.text.length) && gone.at(-1 - same) === e.text.at(-1 - same)) same++;
  const end = e.from + e.text.length - same;
  const lines = text.split("\n");
  const kinds = lineKinds(text);
  const item = (i: number) => ITEM.has(kinds[i]);
  const row = (at: number) => text.slice(0, at).split("\n").length - 1;
  // the first line the edit did not write in
  let from = row(end) + Number(end !== lineStart(text, end));
  if (!item(from)) from++;
  if (!item(from)) return e;

  const was = lineKinds(src);
  const over = from - (lines.length - was.length) - 1;
  // at the head of its list, and there before
  if (!item(from - 1) && !ITEM.has(was[over])) return e;
  let [top, foot] = [from, from];
  while (item(top - 1)) top--;
  while (item(foot + 1)) foot++;
  const old = lines.slice(top, foot + 1);
  // what was not the first of its list and now is
  const before = renumber(src.split("\n"));
  const next = renumber(old, from - top, (i) => (parseInt(before[top + i - lines.length + was.length].trimStart()) > 1 ? 1 : undefined));
  if (next.every((l, i) => l === old[i])) return e;

  const now = [...lines.slice(0, top), ...next, ...lines.slice(foot + 1)];
  const whole = now.join("\n");
  /** An offset stays by the same words, which are at its line's end. */
  const moved = (at: number) => {
    const i = row(at);
    const start = now.slice(0, i).reduce((n, l) => n + l.length + 1, 0);
    return at === lineStart(text, at) ? start : Math.max(start, start + now[i].length - (lineEnd(text, at) - at));
  };
  return { ...difference(src, whole), select: [moved(e.select[0]), moved(e.select[1])] };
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

/** A line of nothing but a marker, before the space that goes after it. */
const BARE = /^(\s*([-*+]|\d+[.)])|#{1,3}|>)$/;

/** Why a space or an indent straight after a marker is not taken: it would be there and not be seen. */
export const ENOUGH = "one space is enough after the marker";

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
    const from = lineStart(src, start);
    const before = src.slice(from, start);
    // a marker with nothing after it yet is given its space
    if ((kinds[0] === "p" || kinds[0] === "quote") && BARE.test(before)) return { from: start, to: start, text: " ", select: [start + 1, start + 1] };
    if (/\s$/.test(before) && before === markerOf(src.slice(from, lineEnd(src, start)), kinds[0])) return { ...still, why: ENOUGH };
    const opened = before.trim() !== "";
    return soft || opened ? { from: start, to: start, text: INDENT, select: [start + INDENT.length, start + INDENT.length] } : still;
  }
  const e = soft ? shiftLines(src, start, end, INDENT, by) : null;
  if (e) return e;
  return by > 0 || kinds[0] === "code" ? still : null;
}

/**
 * What Backspace does straight after a line's marker, which it takes as one
 * thing: an item inside another comes out a level, and anything else is plain
 * text again. Null anywhere else.
 */
export function untypeMarker(src: string, at: number): Edit | null {
  const from = lineStart(src, at);
  const kind = lineKinds(src)[src.slice(0, at).split("\n").length - 1];
  if (from === at || src.slice(from, at) !== markerOf(src.slice(from, lineEnd(src, at)), kind)) return null;
  const out = nestItems(src, at, at, -1);
  return out && !out.why ? out : { from, to: at, text: "", select: [from, from] };
}

/**
 * The source `start`…`end` selects, for the clipboard. Where it runs from an
 * item's first word on to other lines, that item's marker, which no caret goes
 * before, is with it.
 */
export function copied(src: string, start: number, end: number): string {
  const from = lineStart(src, start);
  const kind = lineKinds(src)[src.slice(0, start).split("\n").length - 1];
  const words = src.slice(start, end);
  return words.includes("\n") && ITEM.has(kind) && start - from <= markerOf(src.slice(from, lineEnd(src, start)), kind).length ? src.slice(from, end) : words;
}

/**
 * What a paste of a list puts in for the caret at `at`, or null for one that
 * goes in as it is. An empty item becomes the first of those pasted, and after
 * words the list begins on a line of its own.
 */
export function pasted(src: string, at: number, text: string): Edit | null {
  const kind = lineKinds(src)[src.slice(0, at).split("\n").length - 1];
  const first = text.split("\n", 1)[0];
  if (!(kind === "p" || ITEM.has(kind)) || !(MARK.bullet.test(first) || MARK.number.test(first)) || src.slice(at, lineEnd(src, at)).trim() !== "") return null;
  const from = lineStart(src, at);
  const before = src.slice(from, at);
  const over = ITEM.has(kind) && before === markerOf(before, kind);
  if (!over && (before.trim() === "" || !text.includes("\n"))) return null;
  const pad = /^\s*/.exec(before)![0];
  const put = over ? text.replace(/^(?=.*\S)/gm, pad) : `\n${text}`;
  const start = over ? from : at;
  return { from: start, to: at, text: put, select: [start + put.length, start + put.length] };
}
