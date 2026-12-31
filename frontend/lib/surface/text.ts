/** Moving through plain text: by character, by word, by line. All pure. */

/**
 * Replaces `from`…`to` with `text`, then selects `select`, in the new text's
 * offsets. One that changes nothing may say `why`, for whoever pressed the key.
 */
export type Edit = { from: number; to: number; text: string; select: readonly [number, number]; why?: string };

/** A selection: where it was begun, and where it has got to. The caret is at `head`. */
export type Sel = { anchor: number; head: number };

export const applied = (src: string, e: Pick<Edit, "from" | "to" | "text">) => src.slice(0, e.from) + e.text + src.slice(e.to);

/** ⌘ is the command key on Apple's systems, Ctrl everywhere else. */
export const mac = () => typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform);

export const lineStart = (text: string, at: number) => (at <= 0 ? 0 : text.lastIndexOf("\n", at - 1) + 1);

export const lineEnd = (text: string, at: number) => {
  const nl = text.indexOf("\n", at);
  return nl === -1 ? text.length : nl;
};

/** Which line `at` is on, the first being 0. */
export const rowOf = (text: string, at: number) => text.slice(0, at).split("\n").length - 1;

const GRAPHEMES = typeof Intl !== "undefined" && "Segmenter" in Intl ? new Intl.Segmenter() : null;

/** Where a caret can stand in `text`, both ends included: never inside an emoji or an accented letter. */
export function stops(text: string): number[] {
  if (!GRAPHEMES || /^[\x00-\x7f]*$/.test(text)) return Array.from({ length: text.length + 1 }, (_, i) => i);
  return [...Array.from(GRAPHEMES.segment(text), (s) => s.index), text.length];
}

/** One character on (`by` 1) or back (-1). */
export function step(text: string, at: number, by: 1 | -1): number {
  if (by > 0) {
    if (at >= text.length) return text.length;
    return text[at] === "\n" ? at + 1 : at + stops(text.slice(at, lineEnd(text, at)))[1];
  }
  if (at <= 0) return 0;
  return text[at - 1] === "\n" ? at - 1 : lineStart(text, at) + stops(text.slice(lineStart(text, at), at)).at(-2)!;
}

const WORD = /[\p{L}\p{N}\p{M}_]/u;

/** Past the word beside `at`, and whatever stands between. */
export function wordStep(text: string, at: number, by: 1 | -1): number {
  const next = (i: number) => (by > 0 ? text[i] : text[i - 1]);
  let i = at;
  while (next(i) !== undefined && !WORD.test(next(i))) i += by;
  while (next(i) !== undefined && WORD.test(next(i))) i += by;
  return i;
}

/** The word, the run of spaces or the run of signs at `at`, for a double click. */
export function wordAt(text: string, at: number): [number, number] {
  const kind = (c: string | undefined) => (c === undefined || c === "\n" ? null : WORD.test(c) ? "w" : /\s/.test(c) ? "s" : "p");
  const k = kind(text[at]) ?? kind(text[at - 1]);
  if (!k) return [at, at];
  let from = at;
  let to = at;
  while (kind(text[from - 1]) === k) from--;
  while (kind(text[to]) === k) to++;
  return [from, to];
}

/** What turned `was` into `now`, taken as one change. */
export function difference(was: string, now: string): { from: number; to: number; text: string } {
  const most = Math.min(was.length, now.length);
  let head = 0;
  while (head < most && was[head] === now[head]) head++;
  let tail = 0;
  while (tail < most - head && was[was.length - 1 - tail] === now[now.length - 1 - tail]) tail++;
  return { from: head, to: was.length - tail, text: now.slice(head, now.length - tail) };
}
