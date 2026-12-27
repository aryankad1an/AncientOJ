/**
 * What each Markdown tool does to a source, as plain arithmetic on the text and
 * the selection. Nothing here touches the DOM: an `Edit` says which range to
 * replace, with what, and what to select afterwards, and the surface makes it.
 */
import { MARK } from "./markdown";
import { renumber } from "./mdlist";
import { lineEnd, lineStart, type Edit } from "./surface/text";

type Sel = { value: string; start: number; end: number };

export type Tool =
  | "bold"
  | "italic"
  | "code"
  | "heading"
  | "bullets"
  | "numbers"
  | "quote"
  | "block"
  | "maths"
  | "mathblock"
  | "link"
  | "mention";

/** A tool as the toolbar shows it: its name, its letter with ⌘ or ctrl, and the Markdown it writes. */
export type ToolDef = { tool: Tool | "picture"; label: string; key?: string; writes: string };

/** Offered where the host keeps pictures beside the text. It asks for a file rather than editing the source. */
export const PICTURE: ToolDef = { tool: "picture", label: "Picture", writes: "![](figure.png)" };

/** Three groups, in the order a writer reaches for them: marks, blocks, inserts. */
export const TOOL_GROUPS: (ToolDef & { tool: Tool })[][] = [
  [
    { tool: "bold", label: "Bold", key: "B", writes: "**words**" },
    { tool: "italic", label: "Italic", key: "I", writes: "*words*" },
    { tool: "code", label: "Inline code", key: "E", writes: "`code`" },
    { tool: "link", label: "Link", key: "K", writes: "[words](url)" },
  ],
  [
    { tool: "heading", label: "Heading", writes: "## " },
    { tool: "quote", label: "Quote", writes: "> " },
    { tool: "bullets", label: "Bulleted list", writes: "- " },
    { tool: "numbers", label: "Numbered list", writes: "1. " },
  ],
  [
    { tool: "block", label: "Code block", writes: "```" },
    { tool: "maths", label: "Inline maths", writes: "$x^2$" },
    { tool: "mathblock", label: "Maths block", writes: "$$" },
    { tool: "mention", label: "Mention someone", writes: "@handle" },
  ],
];

/** Start of the line `at` is on, and the end of the line `to` is on. */
const lines = (v: string, at: number, to: number) => [lineStart(v, at), lineEnd(v, to)] as const;

/** The indent and marker a line opens with, of whatever kind. */
const LEAD = /^\s*(?:(?:[-*+]|\d+[.)]|#{1,3})\s+|>\s?)?/;
const leadOf = (line: string) => LEAD.exec(line)![0].length;

/** What is selected without the marker it starts on, or the blanks round it. */
function words({ value: v, start: s, end: e }: Sel): [number, number] {
  const from = lineStart(v, s);
  let start = Math.max(s, Math.min(e, from + leadOf(v.slice(from, lineEnd(v, s)))));
  let end = e;
  while (start < end && /\s/.test(v[start])) start++;
  while (start < end && /\s/.test(v[end - 1])) end--;
  return start < end ? [start, end] : [s, s];
}

/**
 * Marks around the selection, or around a placeholder that is left selected so
 * typing replaces it. A selection that is already marked is unmarked. Marks do
 * not run past a line, so of several each has its own.
 */
function wrap(sel: Sel, mark: string, placeholder: string): Edit {
  const { value: v } = sel;
  const [s, e] = words(sel);
  const n = mark.length;
  if (v.slice(s, e).includes("\n")) {
    const parts = v.slice(s, e).split("\n").map((l, i) => {
      const [a, b] = l.trim() === "" ? [0, 0] : [i ? leadOf(l) : 0, l.trimEnd().length];
      return { before: l.slice(0, a), words: l.slice(a, b), after: l.slice(b) };
    });
    const marked = (w: string) => w.length > 2 * n && w.startsWith(mark) && w.endsWith(mark);
    const on = parts.every((p) => !p.words || marked(p.words));
    const set = (w: string) => (!w || (!on && marked(w)) ? w : on ? w.slice(n, -n) : mark + w + mark);
    const text = parts.map((p) => p.before + set(p.words) + p.after).join("\n");
    return { from: s, to: e, text, select: [s, s + text.length] };
  }
  if (s >= n && v.slice(s - n, s) === mark && v.slice(e, e + n) === mark) {
    const inner = v.slice(s, e);
    return { from: s - n, to: e + n, text: inner, select: [s - n, s - n + inner.length] };
  }
  const inner = s === e ? placeholder : v.slice(s, e);
  return { from: s, to: e, text: mark + inner + mark, select: [s + n, s + n + inner.length] };
}

/**
 * A marker at the head of every selected line, in place of one of another kind.
 * When every line already has it, the marker comes off instead, so the button
 * is a toggle. The blank lines among several are left alone.
 */
function prefix({ value: v, start: s, end: e }: Sel, kind: "heading" | "bullet" | "number" | "quote"): Edit {
  const [from, to] = lines(v, s, e > s && v[e - 1] === "\n" ? e - 1 : e);
  const block = v.slice(from, to).split("\n");
  const has = MARK[kind];
  const on = block.every((l) => has.test(l) || (block.length > 1 && l.trim() === "")) && block.some((l) => has.test(l));
  const list = kind === "bullet" || kind === "number";
  const put = { heading: "## ", bullet: "- ", number: "1. ", quote: "> " }[kind];
  let next = block.map((l) => {
    if (on) return l.replace(has, "");
    if (block.length > 1 && l.trim() === "" && kind !== "quote") return l;
    // an item keeps its place in the list
    return (list ? /^\s*/.exec(l)![0] : "") + put + l.slice(leadOf(l));
  });
  if (kind === "number" && !on) {
    // counted on from the items above
    const above = from ? v.slice(0, from - 1).split("\n") : [];
    next = renumber([...above, ...next], above.length).slice(above.length);
  }
  const text = next.join("\n");

  // With nothing selected the caret stays in the words, moved by what the
  // marker added or took away. Selecting the new `## ` instead meant the
  // first letter typed replaced it, and the heading vanished as it began.
  if (s === e) {
    const caret = Math.max(from + (on ? 0 : leadOf(text)), s + text.length - block[0].length);
    return { from, to, text, select: [caret, caret] };
  }
  return { from, to, text, select: [from, from + text.length] };
}

/**
 * A fence on lines of its own, around the selection or `placeholder`, which is
 * left selected so typing replaces it.
 */
function fence({ value: v, start: s, end: e }: Sel, mark: string, placeholder = ""): Edit {
  // an item or a heading with nothing in it yet gives its line up
  const line = lineStart(v, s);
  const from = s - line === leadOf(v.slice(line, lineEnd(v, s))) && v.slice(e, lineEnd(v, e)).trim() === "" && s === e ? line : s;
  const lead = from > 0 && v[from - 1] !== "\n" ? "\n" : "";
  const body = s === e ? placeholder : v.slice(s, e).replace(/\n$/, "");
  const text = `${lead}${mark}\n${body}\n${mark}\n`;
  const at = from + lead.length + mark.length + 1;
  return { from, to: e, text, select: [at, at + body.length] };
}

/** `[text](https://)`, with whichever half is still to be written selected. */
function link(sel: Sel): Edit {
  const { value: v } = sel;
  const [s, last] = words(sel);
  // a link does not run past its line
  const e = Math.min(last, lineEnd(v, s));
  const label = v.slice(s, e);
  const url = "https://";
  if (label) {
    const at = s + label.length + 3;
    return { from: s, to: e, text: `[${label}](${url})`, select: [at, at + url.length] };
  }
  return { from: s, to: e, text: `[text](${url})`, select: [s + 1, s + 5] };
}

export function applyTool(tool: Tool, sel: Sel): Edit {
  switch (tool) {
    case "bold":
      return wrap(sel, "**", "bold");
    case "italic":
      return wrap(sel, "*", "italic");
    case "code":
      return wrap(sel, "`", "code");
    case "maths":
      return wrap(sel, "$", "x^2");
    case "heading":
      return prefix(sel, "heading");
    case "bullets":
      return prefix(sel, "bullet");
    case "numbers":
      return prefix(sel, "number");
    case "quote":
      return prefix(sel, "quote");
    case "block":
      return fence(sel, "```");
    case "mathblock":
      return fence(sel, "$$", "\\sum_{i=1}^{n} i = \\frac{n(n+1)}{2}");
    case "link":
      return link(sel);
    case "mention": {
      const { value: v, start: s } = sel;
      const text = s > 0 && !/\s/.test(v[s - 1]) ? " @" : "@";
      return { from: s, to: sel.end, text, select: [s + text.length, s + text.length] };
    }
  }
}

/** The shortcut each tool answers to, with ⌘ on a Mac and ctrl elsewhere. */
export const SHORTCUT: Partial<Record<string, Tool>> = Object.fromEntries(
  TOOL_GROUPS.flat().flatMap((t) => (t.key ? [[t.key.toLowerCase(), t.tool]] : [])),
);

/** A list item or a quote line, to the caret. A quote needs no space after its `>`; an item does. */
const ITEM = /^(\s*)([-*+]|\d+[.)]|>)(\s+|(?<=>))(.*)$/;

/**
 * Enter inside a list or a quote carries the marker to the next line, and the
 * next numeral in a numbered list. Enter on an item left empty ends the list,
 * the way every editor people already know does. Null when Enter is ordinary.
 */
export function continueList({ value: v, start: s, end: e }: Sel): Edit | null {
  if (s !== e) return null;
  const [from] = lines(v, s, s);
  const m = ITEM.exec(v.slice(from, s));
  if (!m) return null;
  const [, pad, marker, gap, rest] = m;

  if (rest.trim() === "") {
    return { from, to: s, text: "", select: [from, from] };
  }

  const num = /^(\d+)([.)])$/.exec(marker);
  const next = num ? `${Number(num[1]) + 1}${num[2]}` : marker;
  const text = `\n${pad}${next}${gap}`;
  return { from: s, to: s, text, select: [s + text.length, s + text.length] };
}

const QUOTED = /^>\s?/;

/**
 * Shift+Enter on a quote line: a break that stays in the quote, the next line
 * opening with the same `>`. Even on a line left empty, where it is the blank
 * line between two paragraphs of one quote. A line without the `>` would be
 * read as a paragraph after the quote. Null off a quote line.
 */
export function breakQuote({ value: v, start: s, end: e }: Sel): Edit | null {
  if (s !== e) return null;
  const [from] = lines(v, s, s);
  const m = QUOTED.exec(v.slice(from, s));
  if (!m) return null;
  const text = `\n${m[0]}`;
  return { from: s, to: s, text, select: [s + text.length, s + text.length] };
}
