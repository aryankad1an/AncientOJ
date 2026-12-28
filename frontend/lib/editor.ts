/** The editor's text work: highlighting, bracket matching, search, offset arithmetic. All pure. */
import type { Language } from "./content";

/* ------------------------------------------------------------ highlight */

const escapeHtml = (s: string) =>
  /[&<>]/.test(s) ? s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;") : s;

/** Enough of a tokeniser for the eye: comments, strings, numbers, the word lists in `data/judge.json`. */
function tokenPattern(lang: Language) {
  const line = lang.lineComment === "#" ? "#[^\\n]*" : "//[^\\n]*|/\\*[\\s\\S]*?(?:\\*/|$)";
  const triple = lang.id === "python3" ? '"""[\\s\\S]*?(?:"""|$)|' + "'''[\\s\\S]*?(?:'''|$)|"
    : lang.id === "java17" ? '"""[\\s\\S]*?(?:"""|$)|' : "";
  return new RegExp(
    `(${line})|(${triple}"(?:[^"\\\\\\n]|\\\\.)*"?|'(?:[^'\\\\\\n]|\\\\.)*'?)|(\\b\\d[\\w.]*)|([A-Za-z_]\\w*)`,
    "g",
  );
}

/** What a line starts inside of: nothing, a block comment, or a triple-quoted string. */
type Carry = "" | "/*" | '"""' | "'''";
const CLOSER = { "/*": "*/", '"""': '"""', "'''": "'''" } as const;

/** A comment or string that runs off the end of its line, and so into the next one. */
function carryOf(token: string): Carry {
  for (const open of ["/*", '"""', "'''"] as const) {
    if (!token.startsWith(open)) continue;
    const close = CLOSER[open];
    return token.length >= open.length + close.length && token.endsWith(close) ? "" : open;
  }
  return "";
}

/** `\n`, `\x41`, `\u{1f600}`: what a string or character writes with a backslash, found in escaped HTML */
const ESCAPE = /\\(?:u\{[^}]*\}|u[\da-fA-F]{4}|x[\da-fA-F]{1,2}|[0-7]{1,3}|&\w+;|.)/g;

/**
 * The class a listed word is painted with, if it is the language's here. After
 * a dot or an arrow it is a member, painted as any other member is, and the
 * name of a library function that is not called is a name of your own.
 */
function kindOf(kind: string | undefined, before: string, after: string) {
  if (!kind || kind === "k") return kind;
  if (/(?:^|[^.])\.\s*$/.test(before)) return;
  if (kind !== "f") return kind;
  return /^!?\s*\(/.test(after) && !/->\s*$/.test(before) ? "b" : undefined;
}

type Name = { word: string; at: number; call: boolean };
type Span = { from: number; to: number };

/** One line, tokenised. Offsets are within the line, so a line that did not change is kept as it was. */
export type Line = {
  text: string;
  /** what the line starts inside of */
  open: Carry;
  /** what the next line starts inside of */
  carry: Carry;
  html: string;
  names: Name[];
  /** comments and strings; with `open` set, the first goes on from the line before */
  ignored: Span[];
};

function tokenize(text: string, open: Carry, re: RegExp, words: Map<string, string>): Line {
  const names: Name[] = [];
  const ignored: Span[] = [];
  // every line is self-contained, so the editor can repaint blocks of lines independently
  const wrap = (kind: string, s: string) => {
    const inner = escapeHtml(s);
    return `<i class="t-${kind}">${kind === "s" ? inner.replace(ESCAPE, '<i class="t-e">$&</i>') : inner}</i>`;
  };
  let html = "";
  let start = 0;

  if (open) {
    const end = text.indexOf(CLOSER[open]);
    start = end < 0 ? text.length : end + CLOSER[open].length;
    ignored.push({ from: 0, to: start });
    html = wrap(open === "/*" ? "c" : "s", text.slice(0, start));
    if (end < 0) return { text, open, carry: open, html, names, ignored };
  }

  let carry: Carry = "";
  let last = start;
  let m: RegExpExecArray | null;
  re.lastIndex = start;
  while ((m = re.exec(text))) {
    html += escapeHtml(text.slice(last, m.index));
    const [token, comment, str, num, word] = m;
    if (comment || str) {
      ignored.push({ from: m.index, to: re.lastIndex });
      html += wrap(comment ? "c" : "s", token);
      carry = carryOf(token);
    } else if (num) html += `<i class="t-n">${num}</i>`;
    else {
      const kind = kindOf(words.get(word), text.slice(Math.max(m.index - 8, 0), m.index), text.slice(re.lastIndex, re.lastIndex + 8));
      if (!kind) names.push({ word, at: m.index, call: text[re.lastIndex] === "(" });
      html += kind ? `<i class="t-${kind}">${word}</i>` : word;
    }
    last = m.index + token.length;
  }
  html += escapeHtml(text.slice(last));
  return { text, open, carry, html, names, ignored };
}

/** Lines of highlighted markup that are painted, and skipped, together. */
export type Block = { id: number; rows: Line[] };
const BLOCK_ROWS = 32;
let blockIds = 0;

/**
 * Cuts lines into blocks. The ids of the blocks they replace are handed on, so
 * the elements that draw them stay put: a new element among the others would
 * have the browser restyle every block. A block may grow to twice the usual
 * size before it splits, so a run of new lines does not add one each time.
 */
function chunk(rows: Line[], from: number, to: number, ids: number[], out: Block[]) {
  const most = Math.ceil((to - from) / BLOCK_ROWS);
  const n = ids.length ? Math.max(Math.ceil((to - from) / (2 * BLOCK_ROWS)), Math.min(ids.length, most)) : most;
  for (let k = 0; k < n; k++) {
    const a = from + Math.round(((to - from) * k) / n);
    const b = from + Math.round(((to - from) * (k + 1)) / n);
    out.push({ id: ids[k] ?? blockIds++, rows: rows.slice(a, b) });
  }
}

/** The tokenised source. Offsets across the whole text are worked out only when asked for. */
export class Highlighted {
  #names?: Name[];
  #ignored?: Span[];

  constructor(
    readonly rows: Line[],
    readonly blocks: Block[],
    readonly lang: Language,
    readonly words: Map<string, string>,
  ) {}

  /** identifiers outside the word lists, in source order */
  get names() {
    if (!this.#names) {
      const out: Name[] = [];
      let at = 0;
      for (const row of this.rows) {
        for (const n of row.names) out.push({ word: n.word, at: at + n.at, call: n.call });
        at += row.text.length + 1;
      }
      this.#names = out;
    }
    return this.#names;
  }

  /** comments and string literals, one span each even across lines */
  get ignored() {
    if (!this.#ignored) {
      const out: Span[] = [];
      let at = 0;
      for (const row of this.rows) {
        row.ignored.forEach((s, i) => {
          if (i === 0 && row.open && out.length) out[out.length - 1].to = at + s.to;
          else out.push({ from: at + s.from, to: at + s.to });
        });
        at += row.text.length + 1;
      }
      this.#ignored = out;
    }
    return this.#ignored;
  }
}

/**
 * Tokenises the source. Given the previous result, only the lines a change
 * touched are tokenised again, and after them only those a comment or string
 * the change opened or closed still reaches.
 */
export function highlight(
  src: string | string[],
  lang: Language,
  words: Map<string, string>,
  prev?: Highlighted,
): Highlighted {
  const lines = typeof src === "string" ? src.split("\n") : src;
  const same = prev?.lang === lang && prev.words === words;
  const old = same ? prev.rows : [];

  const shared = Math.min(old.length, lines.length);
  let head = 0;
  while (head < shared && old[head].text === lines[head]) head++;
  if (same && head === lines.length && head === old.length) return prev;
  let tail = 0;
  while (tail < shared - head && old[old.length - 1 - tail].text === lines[lines.length - 1 - tail]) tail++;

  const shift = old.length - lines.length;
  const re = tokenPattern(lang);
  const rows = old.slice(0, head);
  let open: Carry = head ? old[head - 1].carry : "";
  let stop = head;
  for (; stop < lines.length; stop++) {
    if (stop >= lines.length - tail && old[stop + shift].open === open) break;
    const row = tokenize(lines[stop], open, re, words);
    rows.push(row);
    open = row.carry;
  }
  for (let i = stop + shift; i < old.length; i++) rows.push(old[i]);

  // Blocks clear of the change are kept as they were, so only those it touched are painted again.
  const blocks: Block[] = [];
  const touched: number[] = [];
  let from = head;
  let to = stop;
  let at = 0;
  let pending = true;
  for (const b of same ? prev.blocks : []) {
    const end = at + b.rows.length;
    // lines added without changing any old one go into the block above them
    if (end < head || (end === head && stop + shift > head)) blocks.push(b);
    else if (at >= stop + shift) {
      if (pending) chunk(rows, from, to, touched, blocks);
      pending = false;
      blocks.push(b);
    } else {
      touched.push(b.id);
      from = Math.min(from, at);
      to = Math.max(to, end - shift);
    }
    at = end;
  }
  if (pending) chunk(rows, from, to, touched, blocks);

  return new Highlighted(rows, blocks, lang, words);
}

/** `highlight` that remembers what it last returned, and starts from there each time. */
export function highlighter() {
  let last: Highlighted | undefined;
  return (lines: string[], lang: Language, words: Map<string, string>) =>
    (last = highlight(lines, lang, words, last));
}

/* -------------------------------------------------------------- offsets */

/** Offset of the first character of every line, for offset → row lookups. */
export function lineStarts(src: string) {
  const starts = [0];
  for (let i = src.indexOf("\n"); i >= 0; i = src.indexOf("\n", i + 1)) starts.push(i + 1);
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

type Row = { line: number; col: number; len: number };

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
  if (!line.includes("\t")) return line.length;
  let n = 0;
  for (let i = 0; i < line.length; i++) {
    n = line[i] === "\t" ? n + tab - (n % tab) : n + 1;
  }
  return n;
}

/* ------------------------------------------------------------- brackets */

const OPEN = "([{";
const CLOSE = ")]}";
const PARTNER: Record<string, string> = { ")": "(", "]": "[", "}": "{", "(": ")", "[": "]", "{": "}" };
const isBracket = (c: string) => OPEN.includes(c) || CLOSE.includes(c);

/**
 * Visits the brackets that are code, not text in a comment or string, from
 * `at` towards the end (`step` 1) or the start (`step` -1), until `visit` says stop.
 */
function walkBrackets(
  index: Highlighted,
  starts: number[],
  at: number,
  step: 1 | -1,
  visit: (at: number, c: string) => boolean,
) {
  const { rows } = index;
  let r = lineOf(starts, at);
  let col = at - starts[r];
  for (; r >= 0 && r < rows.length; r += step, col = step > 0 ? 0 : Infinity) {
    const { text, ignored } = rows[r];
    if (step < 0) col = Math.min(col, text.length - 1); // backwards from a line's end starts on its last character
    let k = step > 0 ? 0 : ignored.length - 1;
    for (; col >= 0 && col < text.length; col += step) {
      while (step > 0 ? k < ignored.length && ignored[k].to <= col : k >= 0 && ignored[k].from > col) k += step;
      const span = ignored[k];
      if (span && span.from <= col && col < span.to) {
        col = step > 0 ? span.to - 1 : span.from; // over the whole comment or string at once
        continue;
      }
      if (isBracket(text[col]) && visit(starts[r] + col, text[col])) return;
    }
  }
}

/** Where the opener at `at` closes, as a scan from the top of the file would pair it. */
function closerOf(index: Highlighted, starts: number[], at: number, c: string) {
  // brackets before the opener cannot reach past it, so the scan starts there
  const stack = [c];
  let found: number | null = null;
  walkBrackets(index, starts, at + 1, 1, (i, d) => {
    if (OPEN.includes(d)) stack.push(d);
    else if (stack[stack.length - 1] === PARTNER[d] && (stack.pop(), !stack.length)) found = i;
    return found !== null;
  });
  return found;
}

/** Where the closer at `at` opens: its likely partner looking back, checked from that side. */
function openerOf(index: Highlighted, starts: number[], at: number, c: string) {
  const stack = [c];
  let guess: number | null = null;
  let tangled = false;
  walkBrackets(index, starts, at - 1, -1, (i, d) => {
    if (CLOSE.includes(d)) stack.push(d);
    else if (PARTNER[stack[stack.length - 1]] !== d) tangled = true;
    else if ((stack.pop(), !stack.length)) guess = i;
    return tangled || guess !== null;
  });
  if (!tangled) return guess !== null && closerOf(index, starts, guess, PARTNER[c]) === at ? guess : null;

  // mismatched brackets on the way back: only a scan from the top settles it
  const open: [number, string][] = [];
  let found: number | null = null;
  walkBrackets(index, starts, 0, 1, (i, d) => {
    const top = open[open.length - 1];
    if (i === at) found = top?.[1] === PARTNER[d] ? top[0] : null;
    else if (OPEN.includes(d)) open.push([i, d]);
    else if (top?.[1] === PARTNER[d]) open.pop();
    return i === at;
  });
  return found;
}

/** The character at `at` if it is a bracket in code rather than in a comment or string. */
function codeBracket(index: Highlighted, starts: number[], at: number) {
  if (at < 0) return null;
  const r = lineOf(starts, at);
  const col = at - starts[r];
  const row = index.rows[r];
  const c = row?.text[col];
  return c && isBracket(c) && !row.ignored.some((s) => s.from <= col && col < s.to) ? c : null;
}

/**
 * The bracket the caret is on, and its partner. Looks behind the caret first.
 * Only the brackets between the two are read, not the whole file.
 */
export function bracketAt(
  caret: number,
  index: Highlighted,
  starts: number[],
): { a: number; b: number | null } | null {
  for (const i of [caret - 1, caret]) {
    const c = codeBracket(index, starts, i);
    if (c) return { a: i, b: OPEN.includes(c) ? closerOf(index, starts, i, c) : openerOf(index, starts, i, c) };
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

/** Does `hay` contain the letters of `needle` in order? Catches camelCase. */
export function subsequence(needle: string, hay: string) {
  let i = 0;
  const h = hay.toLowerCase();
  for (let j = 0; j < h.length && i < needle.length; j++) {
    if (h[j] === needle[i]) i += 1;
  }
  return i === needle.length;
}
