/**
 * The editor's line commands, as VS Code has them: move, copy, delete, comment
 * and indent whole lines, smart Home, select a line, select the next match.
 * Pure: each takes the text and the selection and says what to change, so the
 * editor applies it in one write and the browser's undo keeps it as one step.
 */

/** Replace `[from, to)` with `text`, then select `sel` (offsets in the new text). */
export type Edit = { from: number; to: number; text: string; sel: readonly [number, number] };

const startOf = (v: string, at: number) => (at <= 0 ? 0 : v.lastIndexOf("\n", at - 1) + 1);

/**
 * The whole lines a selection touches, as `[start, end)` without the last
 * newline. A selection that ends at the very start of a line does not take
 * that line: dragging down to the next line's edge selects only the ones above.
 */
export function lineSpan(v: string, s: number, t: number): [number, number] {
  const last = t > s && v[t - 1] === "\n" ? t - 1 : t;
  const nl = v.indexOf("\n", last);
  return [startOf(v, s), nl === -1 ? v.length : nl];
}

/** The text of the line the caret is on, with its newline: what Ctrl+C copies with nothing selected. */
export function lineText(v: string, at: number) {
  const [a, b] = lineSpan(v, at, at);
  return v.slice(a, b) + "\n";
}

/** Alt+Up / Alt+Down: the lines trade places with the one above or below. */
export function moveLines(v: string, s: number, t: number, dir: -1 | 1): Edit | null {
  const [a, b] = lineSpan(v, s, t);
  const block = v.slice(a, b);
  if (dir < 0) {
    if (a === 0) return null;
    const pa = startOf(v, a - 1);
    const prev = v.slice(pa, a - 1);
    const d = prev.length + 1;
    return { from: pa, to: b, text: `${block}\n${prev}`, sel: [s - d, t - d] };
  }
  if (b === v.length) return null;
  const nl = v.indexOf("\n", b + 1);
  const ne = nl === -1 ? v.length : nl;
  const next = v.slice(b + 1, ne);
  const d = next.length + 1;
  // a selection reaching the next line's edge has nowhere to reach once the block is last
  return { from: a, to: ne, text: `${next}\n${block}`, sel: [s + d, Math.min(t + d, v.length)] };
}

/** Shift+Alt+Up / Down: the lines again, above or below; the selection goes with the copy. */
export function copyLines(v: string, s: number, t: number, dir: -1 | 1): Edit {
  const [a, b] = lineSpan(v, s, t);
  const block = v.slice(a, b);
  if (dir < 0) return { from: a, to: a, text: `${block}\n`, sel: [s, t] };
  const d = block.length + 1;
  return { from: b, to: b, text: `\n${block}`, sel: [s + d, t + d] };
}

/** Ctrl+Shift+K, and what Ctrl+X cuts with nothing selected: the lines, newline and all. */
export function deleteLines(v: string, s: number, t: number): Edit {
  const [a, b] = lineSpan(v, s, t);
  if (b < v.length) return { from: a, to: b + 1, text: "", sel: [a, a] };
  if (a === 0) return { from: 0, to: v.length, text: "", sel: [0, 0] };
  // the last line takes the newline before it instead
  const pa = startOf(v, a - 1);
  return { from: a - 1, to: b, text: "", sel: [pa, pa] };
}

/** Rewrites each line of a span, keeping a lone caret where it was in its line. */
function rewrite(
  v: string,
  s: number,
  t: number,
  each: (line: string) => string,
): Edit | null {
  const [a, b] = lineSpan(v, s, t);
  const before = v.slice(a, b).split("\n");
  const after = before.map(each);
  const text = after.join("\n");
  if (text === v.slice(a, b)) return null;
  if (s !== t) return { from: a, to: b, text, sel: [a, a + text.length] };
  const at = Math.max(a, s + after[0].length - before[0].length);
  return { from: a, to: b, text, sel: [at, at] };
}

const blank = (l: string) => l.trim() === "";
const padOf = (l: string) => l.match(/^[ \t]*/)![0];

/**
 * Ctrl+/: comment the lines out at their shared indent, or, when every line
 * with code on it is already a comment, take the markers off. Blank lines are
 * left alone either way.
 */
export function toggleComment(v: string, s: number, t: number, marker: string): Edit | null {
  const [a, b] = lineSpan(v, s, t);
  const code = v.slice(a, b).split("\n").filter((l) => !blank(l));
  if (code.length === 0) return null;

  if (code.every((l) => l.trimStart().startsWith(marker))) {
    return rewrite(v, s, t, (l) => {
      if (blank(l)) return l;
      const i = l.indexOf(marker);
      const rest = l.slice(i + marker.length);
      return l.slice(0, i) + (rest.startsWith(" ") ? rest.slice(1) : rest);
    });
  }
  const at = Math.min(...code.map((l) => padOf(l).length));
  return rewrite(v, s, t, (l) => (blank(l) ? l : `${l.slice(0, at)}${marker} ${l.slice(at)}`));
}

/** Ctrl+] / Ctrl+[: one step in or out, every line, wherever the caret is in it. */
export function shiftLines(v: string, s: number, t: number, indent: string, dir: -1 | 1): Edit | null {
  if (dir > 0) return rewrite(v, s, t, (l) => (l === "" ? l : indent + l));
  const out = new RegExp(`^(${indent}|\\t| {1,${Math.max(indent.length, 1)}})`);
  return rewrite(v, s, t, (l) => l.replace(out, ""));
}

/** Ctrl+L: the caret's lines, newline included, so a second press takes the next. */
export function selectLines(v: string, s: number, t: number): [number, number] {
  const [a, b] = lineSpan(v, s, t);
  // whole lines already: reach on to the end of the next one
  if (s === a && t === b + 1 && t < v.length) {
    const nl = v.indexOf("\n", t);
    return [a, nl === -1 ? v.length : nl + 1];
  }
  return [a, Math.min(b + 1, v.length)];
}

/** Home: to the line's first character that is not a space, and on a second press to its start. */
export function smartHome(v: string, at: number) {
  const a = startOf(v, at);
  const first = a + padOf(v.slice(a)).length;
  return at === first ? a : first;
}

const WORD = /[\w$]/;

/**
 * Ctrl+D: the word under the caret, or, with something selected, the next
 * place it appears, round to the top when there is none below.
 */
export function selectNext(v: string, s: number, t: number): [number, number] | null {
  if (s === t) {
    let a = s;
    let b = s;
    while (a > 0 && WORD.test(v[a - 1])) a--;
    while (b < v.length && WORD.test(v[b])) b++;
    return a === b ? null : [a, b];
  }
  const needle = v.slice(s, t);
  const i = v.indexOf(needle, t);
  const j = i === -1 ? v.indexOf(needle) : i;
  return j === s ? null : [j, j + needle.length];
}
