/**
 * What each Markdown tool does to a source, as plain arithmetic on the text and
 * the selection. Nothing here touches the DOM: an `Edit` says which range to
 * replace, with what, and what to select afterwards, and the editor applies it
 * through `lib/textarea`, which keeps the browser's undo stack intact.
 */

type Sel = { value: string; start: number; end: number };

export type Edit = {
  /** the range replaced */
  from: number;
  to: number;
  text: string;
  /** what is selected once the text is in, as absolute offsets */
  select: [number, number];
};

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
function lines(v: string, at: number, to: number) {
  const from = v.lastIndexOf("\n", at - 1) + 1;
  const nl = v.indexOf("\n", to);
  return [from, nl === -1 ? v.length : nl] as const;
}

/**
 * Marks around the selection, or around a placeholder that is left selected so
 * typing replaces it. A selection that is already marked is unmarked.
 */
function wrap({ value: v, start: s, end: e }: Sel, mark: string, placeholder: string): Edit {
  const n = mark.length;
  if (s >= n && v.slice(s - n, s) === mark && v.slice(e, e + n) === mark) {
    const inner = v.slice(s, e);
    return { from: s - n, to: e + n, text: inner, select: [s - n, s - n + inner.length] };
  }
  const inner = s === e ? placeholder : v.slice(s, e);
  return { from: s, to: e, text: mark + inner + mark, select: [s + n, s + n + inner.length] };
}

/**
 * A marker at the head of every selected line. When every line already has
 * it, the marker comes off instead, so the button is a toggle.
 */
function prefix({ value: v, start: s, end: e }: Sel, marker: (i: number) => string, has: RegExp): Edit {
  const [from, to] = lines(v, s, e);
  const block = v.slice(from, to).split("\n");
  const on = block.every((l) => has.test(l));
  const text = block.map((l, i) => (on ? l.replace(has, "") : marker(i) + l)).join("\n");

  // With nothing selected the caret stays in the words, moved by what the
  // marker added or took away. Selecting the new `## ` instead meant the
  // first letter typed replaced it, and the heading vanished as it began.
  if (s === e && block.length === 1) {
    const shift = text.length - block[0].length;
    const caret = Math.max(from, Math.min(from + text.length, s + shift));
    return { from, to, text, select: [caret, caret] };
  }
  return { from, to, text, select: [from, from + text.length] };
}

/**
 * A fence on lines of its own, around the selection or `placeholder`, which is
 * left selected so typing replaces it.
 */
function fence({ value: v, start: s, end: e }: Sel, mark: string, placeholder = ""): Edit {
  const lead = s > 0 && v[s - 1] !== "\n" ? "\n" : "";
  const body = s === e ? placeholder : v.slice(s, e);
  const text = `${lead}${mark}\n${body}\n${mark}\n`;
  const at = s + lead.length + mark.length + 1;
  return { from: s, to: e, text, select: [at, at + body.length] };
}

/** `[text](https://)`, with whichever half is still to be written selected. */
function link({ value: v, start: s, end: e }: Sel): Edit {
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
      return prefix(sel, () => "## ", /^#{1,3}\s+/);
    case "bullets":
      return prefix(sel, () => "- ", /^\s*[-*+]\s+/);
    case "numbers":
      return prefix(sel, (i) => `${i + 1}. `, /^\s*\d+[.)]\s+/);
    case "quote":
      return prefix(sel, () => "> ", /^>\s?/);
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
