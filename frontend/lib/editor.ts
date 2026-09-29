/** The editor's text work: highlighting, bracket matching, search, offset arithmetic. All pure. */
import type { Language } from "./content";

/* ------------------------------------------------------------ highlight */

const escapeHtml = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** Enough of a tokeniser for the eye: comments, strings, numbers, the word lists in `data/judge.json`. */
function tokenPattern(lang: Language) {
  const line = lang.lineComment === "#" ? "#[^\\n]*" : "//[^\\n]*|/\\*[\\s\\S]*?\\*/";
  return new RegExp(
    `(${line})|("(?:[^"\\\\\\n]|\\\\.)*"?|'(?:[^'\\\\\\n]|\\\\.)*'?)|(\\b\\d[\\w.]*)|([A-Za-z_]\\w*)`,
    "g",
  );
}

export function highlight(src: string, lang: Language, words: Map<string, string>) {
  const re = tokenPattern(lang);
  let out = "";
  let last = 0;
  let m: RegExpExecArray | null;

  while ((m = re.exec(src))) {
    out += escapeHtml(src.slice(last, m.index));
    const [text, comment, str, num, word] = m;
    if (comment) out += `<i class="t-c">${escapeHtml(text)}</i>`;
    else if (str) out += `<i class="t-s">${escapeHtml(text)}</i>`;
    else if (num) out += `<i class="t-n">${escapeHtml(text)}</i>`;
    else {
      const kind = word ? words.get(word) : undefined;
      out += kind ? `<i class="t-${kind}">${escapeHtml(text)}</i>` : escapeHtml(text);
    }
    last = m.index + text.length;
  }
  out += escapeHtml(src.slice(last));
  // <pre> swallows a trailing newline; the caret still needs that last row
  return src.endsWith("\n") ? out + " " : out;
}

/* -------------------------------------------------------------- offsets */

/** Offset of the first character of every line, for offset → row lookups. */
export function lineStarts(src: string) {
  const starts = [0];
  for (let i = 0; i < src.length; i++) if (src[i] === "\n") starts.push(i + 1);
  return starts;
}

/** Which line an offset falls on. Binary search — this runs per decoration. */
export function lineOf(starts: number[], index: number) {
  let lo = 0;
  let hi = starts.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (starts[mid] <= index) lo = mid;
    else hi = mid - 1;
  }
  return lo;
}

export type Row = { line: number; col: number; len: number };

/** A range as one row per line it covers, ready to be drawn on the grid. */
export function spanRows(src: string, from: number, to: number, starts: number[]): Row[] {
  const rows: Row[] = [];
  let i = from;
  while (i < to) {
    const line = lineOf(starts, i);
    const lineEnd = line + 1 < starts.length ? starts[line + 1] - 1 : src.length;
    const end = Math.min(to, lineEnd);
    rows.push({ line, col: i - starts[line], len: Math.max(end - i, 0) });
    i = end + 1;
  }
  return rows;
}

/** Line width in character cells, with tabs advancing to the next stop. */
export function visualWidth(line: string, tab: number) {
  let n = 0;
  for (let i = 0; i < line.length; i++) {
    n = line[i] === "\t" ? n + tab - (n % tab) : n + 1;
  }
  return n;
}

/* ------------------------------------------------------------- brackets */

const OPEN = "([{";
const CLOSE = ")]}";
const PARTNER: Record<string, string> = { ")": "(", "]": "[", "}": "{" };

export type Brackets = {
  /** each matched bracket offset mapped to its partner, both ways */
  pairs: Map<number, number>;
  /** every bracket that is real code rather than text inside a string */
  code: Set<number>;
};

/** Pairs brackets, skipping comments and string bodies — one inside `"a (b"` is not code. */
export function scanBrackets(src: string, lang: Language): Brackets {
  const pairs = new Map<number, number>();
  const code = new Set<number>();
  const stack: number[] = [];
  const hash = lang.lineComment === "#";
  let i = 0;

  while (i < src.length) {
    const c = src[i];

    if (hash && c === "#") {
      while (i < src.length && src[i] !== "\n") i++;
      continue;
    }
    if (!hash && c === "/" && src[i + 1] === "/") {
      while (i < src.length && src[i] !== "\n") i++;
      continue;
    }
    if (!hash && c === "/" && src[i + 1] === "*") {
      i += 2;
      while (i < src.length && !(src[i] === "*" && src[i + 1] === "/")) i++;
      i += 2;
      continue;
    }
    if (c === '"' || c === "'") {
      const quote = c;
      i++;
      while (i < src.length && src[i] !== quote && src[i] !== "\n") {
        i += src[i] === "\\" ? 2 : 1;
      }
      i++;
      continue;
    }

    if (OPEN.includes(c)) {
      code.add(i);
      stack.push(i);
    } else if (CLOSE.includes(c)) {
      code.add(i);
      const top = stack[stack.length - 1];
      if (top !== undefined && src[top] === PARTNER[c]) {
        stack.pop();
        pairs.set(top, i);
        pairs.set(i, top);
      }
    }
    i++;
  }

  return { pairs, code };
}

/** The bracket the caret is on, and its partner. Looks behind the caret first. */
export function bracketAt(caret: number, b: Brackets): { a: number; b: number | null } | null {
  for (const i of [caret - 1, caret]) {
    if (!b.code.has(i)) continue;
    const partner = b.pairs.get(i);
    return { a: i, b: partner ?? null };
  }
  return null;
}

/* --------------------------------------------------------------- search */

export type FindOptions = {
  caseSensitive: boolean;
  wholeWord: boolean;
  regex: boolean;
};

export type Match = { from: number; to: number };

/** Runaway patterns help nobody; past this the panel just says "many". */
const MAX_MATCHES = 2000;

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export function findMatches(
  src: string,
  query: string,
  o: FindOptions,
): { matches: Match[]; error: string | null } {
  if (query === "") return { matches: [], error: null };

  let body = o.regex ? query : escapeRe(query);
  // \b next to a non-word character simply never matches, which is the right
  // answer for "whole word" anyway — no need to special-case punctuation
  if (o.wholeWord) body = `\\b(?:${body})\\b`;

  let re: RegExp;
  try {
    re = new RegExp(body, o.caseSensitive ? "g" : "gi");
  } catch (e) {
    return { matches: [], error: e instanceof Error ? e.message : "bad pattern" };
  }

  const matches: Match[] = [];
  let m: RegExpExecArray | null;
  while ((m = re.exec(src))) {
    if (m[0] === "") {
      // a pattern that matches nothing still has to advance
      re.lastIndex += 1;
      continue;
    }
    matches.push({ from: m.index, to: m.index + m[0].length });
    if (matches.length >= MAX_MATCHES) break;
  }
  return { matches, error: null };
}

/** The match at or after `caret`, wrapping to the first. */
export function matchNear(matches: Match[], caret: number) {
  if (matches.length === 0) return -1;
  const i = matches.findIndex((m) => m.from >= caret);
  return i === -1 ? 0 : i;
}

/* ----------------------------------------------------------- completion */

/** Identifiers, two characters or more — a lone `i` is not worth offering. */
const IDENT = /[A-Za-z_][A-Za-z0-9_]+/g;

/** Does `hay` contain the letters of `needle` in order? Catches camelCase. */
export function subsequence(needle: string, hay: string) {
  let i = 0;
  const h = hay.toLowerCase();
  for (let j = 0; j < h.length && i < needle.length; j++) {
    if (h[j] === needle[i]) i += 1;
  }
  return i === needle.length;
}

/**
 * Every identifier already in the buffer, nearest the caret first — a cheap
 * stand-in for scope.
 */
export function bufferWords(src: string, caret: number, known: (w: string) => boolean) {
  const nearest = new Map<string, number>();
  IDENT.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = IDENT.exec(src))) {
    const w = m[0];
    if (known(w)) continue;
    // the half-typed word under the caret is not a suggestion for itself
    if (m.index <= caret && caret <= m.index + w.length) continue;
    const d = Math.abs(m.index - caret);
    const prev = nearest.get(w);
    if (prev === undefined || d < prev) nearest.set(w, d);
  }
  return [...nearest.entries()].sort((a, b) => a[1] - b[1]).map(([w]) => w);
}
