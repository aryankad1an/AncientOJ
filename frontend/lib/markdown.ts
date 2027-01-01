/**
 * Markdown, parsed into the block model the site renders, so a preview is the
 * page. The subset is deliberate: headings, lists, quotes, fenced code, figures,
 * links, mentions, the marks, and maths in `$…$` / `$$…$$`. Anything else is
 * left as typed.
 */
import type { Align, Block, List, Resolve, Span } from "./content";
import { latexToText } from "./math";

/* ----------------------------------------------------------------- inline */

/*
 * A link is `[text](where)`, and never the `![…](…)` of a picture. A mention is
 * a handle as the register spells them — `@WA_on_test_2`, `@0x3f3f3f3f` — but
 * not the middle of an address, and not the full stop that ends the sentence.
 * The lengths are bounded, so a wall of open brackets is not searched to the
 * end of the text from every one of them.
 */
export const INLINE =
  /((?<!`)(`{1,8})(?!`)[^\n]*?[^`\n]\2(?!`)|\*\*[^*]+\*\*|__[^_]+__|\*[^*\n]+\*|\$[^$\n]+\$|(?<!!)\[[^\[\]\n]{1,500}\]\([^)\s]{1,2000}\)|(?<![\w@])@[A-Za-z0-9_](?:[A-Za-z0-9_.-]*[A-Za-z0-9_])?)/g;

const LINK = /^\[([^\]]+)\]\(([^)\s]+)\)$/;

/** The run of backticks a code span opens and closes with: one, or more when the code holds one. */
export const codeFence = (tok: string) => /^`+/.exec(tok)?.[0] ?? "`";

/**
 * A code span's text, as CommonMark reads it: inside its runs of backticks,
 * with one space taken off each end when both ends have one, so `` `x` ``
 * reads as `x` with its backticks.
 */
export function codeText(tok: string) {
  const n = codeFence(tok).length;
  const inner = tok.slice(n, -n);
  return inner.length > 2 && inner.startsWith(" ") && inner.endsWith(" ") && inner.trim() !== ""
    ? inner.slice(1, -1)
    : inner;
}

/** Where a link may point: the web, a mail address, or somewhere on this site. */
export const safeHref = (href: string) => /^(https?:\/\/|mailto:|\/(?![/\\])|#)/i.test(href);

/** One run of text with the marks the block model carries, plus maths. */
export function spans(text: string): Span[] {
  const out: Span[] = [];
  const push = (s: Span) => {
    if (s.t !== "") out.push(s);
  };

  let at = 0;
  for (const m of text.matchAll(INLINE)) {
    const token = m[0];
    push({ t: text.slice(at, m.index) });
    at = m.index + token.length;

    if (token.startsWith("`")) push({ t: codeText(token), c: true });
    // what bold or italic is put round is read for marks of its own: a link in italics is a link
    else if (token.startsWith("**") || token.startsWith("__"))
      for (const s of spans(token.slice(2, -2))) push({ ...s, b: true });
    else if (token.startsWith("*")) for (const s of spans(token.slice(1, -1))) push({ ...s, i: true });
    else if (token.startsWith("$")) push({ t: token.slice(1, -1), x: true });
    else if (token.startsWith("[")) {
      const [, label, href] = LINK.exec(token) ?? [];
      // an address that could run script is left as the text that was typed
      push(label && safeHref(href) ? { t: label, a: href } : { t: token });
    } else push({ t: token, m: token.slice(1) });
  }
  push({ t: text.slice(at) });

  return out.length > 0 ? out : [{ t: "" }];
}

/* ----------------------------------------------------------------- blocks */

/**
 * The markers a line opens with, as prefixes: what follows the match is the
 * line's text. The one statement of the block grammar — the live editor and
 * its block model read lines with these same patterns, so the page and the
 * editor can never disagree about what a line is.
 */
export const MARK = {
  heading: /^(#{1,3})\s+/,
  bullet: /^\s*[-*+]\s+/,
  number: /^\s*\d+[.)]\s+/,
  quote: /^>\s?/,
  fence: /^\s*```/,
  /** display maths opened and closed on one line */
  mathLine: /^\s*\$\$(.*)\$\$\s*$/,
  /** the second line of a table, told apart loosely while it is being typed */
  tableRule: /^\s*\|?\s*(?::?-{2}|:-|-:)/,
};

/** How far in a line starts, in columns. */
export const indentOf = (line: string) => (/^\s*/.exec(line)?.[0] ?? "").replaceAll("\t", "    ").length;

/** How deep lists go. What is indented further stays at the last level. */
export const DEEPEST = 6;

/**
 * Reads how deep each item of a run of list lines is, from its indent: two
 * columns or more past the item above, or past the margin for the first, is a
 * level in, and coming back out ends the levels it passes. The page's parser
 * and the live editor both count with this. A new reader is made for each run.
 */
export function listDepth() {
  let at = [0];
  return (line: string) => (at = levelsAt(at, line)).length - 1;
}

/** Where each level open at a list line starts, from those open at the one above it. `[0]` is before the first. */
export function levelsAt(above: number[], line: string): number[] {
  const pad = indentOf(line);
  const at = above.filter((from, i) => i === 0 || from <= pad);
  return pad - at[at.length - 1] >= 2 && at.length < DEEPEST ? [...at, pad] : at;
}

/** `| --- | :-: | ---: |` — the row that turns the lines above and below it
 *  into a table, and the only place a column's alignment is stated. */
const CELL = String.raw`\s*(?::?-{2,}:?|:-:?|-:)\s*`;
const RULE = new RegExp(String.raw`^\s*\|?(?:${CELL}\|)+${CELL}\|?\s*$|^\s*\|${CELL}\|\s*$`);
/**
 * A figure, matched anywhere on a line — a picture ending a sentence is still a
 * picture. Its size, if it is given one, comes last: `![](tree.png =300x200)`,
 * or one side of it, `=300x`, for the other to follow. Labs reads the same
 * (labs/src/rules/review.rs).
 */
const IMAGE = /!\[([^\[\]]{0,500})\]\(([^)\s]{1,2000})(?:\s{1,20}"([^"]{0,500})")?(?:\s{1,20}=(\d{0,4})x(\d{0,4}))?\)/;

export type Size = { w?: number; h?: number };

/** Both sides of a picture given one or both, the other following from its own shape where that is known. */
export function sized(want: Size, own: Size | null | undefined): Size {
  if (!want.w === !want.h) return want;
  if (!own?.w || !own.h) return want;
  const side = (n: number) => Math.min(9999, Math.max(1, Math.round(n)));
  return want.w ? { w: want.w, h: side((want.w * own.h) / own.w) } : { w: side((want.h! * own.w) / own.h), h: want.h };
}

const sizeIn = (img: RegExpExecArray): Size => ({ w: Number(img[4]) || undefined, h: Number(img[5]) || undefined });

/** The one picture a block of source is, with the size it is given; null for anything else. */
export function pictureIn(src: string): { name: string; size: Size } | null {
  const img = IMAGE.exec(src);
  return img && img[0] === src.trim() ? { name: img[2], size: sizeIn(img) } : null;
}

/** That picture's source with another size, or none. */
export const resizePicture = (src: string, { w, h }: Size) =>
  src.replace(IMAGE, (_, alt: string, name: string, cap?: string) =>
    `![${alt}](${name}${cap === undefined ? "" : ` "${cap}"`}${w || h ? ` =${w ?? ""}x${h ?? ""}` : ""})`);

/** Builds the figure a line names; a missing file is reported in its place. */
function imageBlock(name: string, alt: string, cap: string | undefined, resolve?: Resolve, want: Size = {}): Block {
  const found = resolve?.(name) ?? null;
  const given = Boolean(want.w || want.h);
  const { w, h } = given ? sized(want, found) : (found ?? {});
  return {
    k: "img",
    name: name.trim(),
    src: found?.src ?? "",
    alt: alt.trim() || name,
    cap: cap?.trim() || undefined,
    w,
    h,
    ...(given && { sized: true }),
  };
}

/** One row of a table, split on the bars that separate its cells. */
const cells = (line: string) =>
  line.trim().replace(/^\|/, "").replace(/\|$/, "").split("|").map((c) => c.trim());

/** `:--`, `:-:`, `--:` — how the column under it is set. */
const columnAlign = (spec: string): Align => {
  const s = spec.trim();
  if (s.startsWith(":") && s.endsWith(":")) return "c";
  if (s.endsWith(":")) return "r";
  return "l";
};

/** Markdown into blocks. A line walker, because fenced code and display maths survive verbatim. */
export function parseMarkdown(text: string, resolve?: Resolve): Block[] {
  const lines = text.replace(/\r\n/g, "\n").split("\n");
  const out: Block[] = [];
  let para: string[] = [];
  /** the lists open at this line, by their level; none at the first where the run began indented */
  let open: List[] = [];
  let depth = listDepth();
  let quote: string[] = [];

  const flushPara = () => {
    // a line break inside a paragraph is kept, as it was typed; a blank line is what ends one
    if (para.length) out.push({ k: "p", s: spans(para.join("\n").trim()) });
    para = [];
  };
  const flushList = () => {
    open = [];
    depth = listDepth();
  };
  const flushQuote = () => {
    if (quote.length) out.push({ k: "quote", s: spans(quote.join("\n").trim()) });
    quote = [];
  };
  const flushAll = () => {
    flushPara();
    flushList();
    flushQuote();
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const trimmed = line.trim();

    if (trimmed.startsWith("```")) {
      flushAll();
      const lang = /^`+\s*([^\s`]*)/.exec(trimmed)?.[1].toLowerCase();
      const body: string[] = [];
      i += 1;
      while (i < lines.length && !lines[i].trim().startsWith("```")) body.push(lines[i++]);
      out.push({ k: "code", t: body.join("\n"), ...(lang && { lang }) });
      continue;
    }

    if (trimmed.startsWith("$$")) {
      flushAll();
      const one = MARK.mathLine.exec(line);
      if (one) {
        out.push({ k: "math", t: one[1].trim() });
        continue;
      }
      const body: string[] = [trimmed.slice(2)];
      i += 1;
      while (i < lines.length && !lines[i].includes("$$")) body.push(lines[i++]);
      if (i < lines.length) body.push(lines[i].slice(0, lines[i].indexOf("$$")));
      out.push({ k: "math", t: body.join("\n").trim() });
      continue;
    }

    if (trimmed === "") {
      flushAll();
      continue;
    }

    const heading = MARK.heading.exec(line);
    if (heading) {
      flushAll();
      /* `#` is the statement's own title and the page already carries one, so
         the levels start at 2 and a `###` lands on 4 — the depth the writer
         asked for, without a second h1 on the page */
      out.push({ k: "h", t: line.slice(heading[0].length).trim(), lvl: heading[1].length + 1 });
      continue;
    }

    if (line.includes("|") && RULE.test((lines[i + 1] ?? "").trim())) {
      flushAll();
      const align = cells(lines[i + 1]).map(columnAlign);
      const head = cells(line).map(spans);
      const rows: Span[][][] = [];
      i += 2;
      while (i < lines.length && lines[i].includes("|") && lines[i].trim() !== "")
        rows.push(cells(lines[i++]).map(spans));
      i -= 1;
      out.push({ k: "table", align, head, rows });
      continue;
    }

    const numbered = MARK.number.exec(line);
    const bullet = numbered ?? MARK.bullet.exec(line);
    if (bullet) {
      flushPara();
      flushQuote();
      const d = depth(line);
      const inside = open[d - 1];
      const beside: Block[] = inside ? ((inside.sub ??= {})[inside.items.length - 1] ??= []) : out;
      const last = beside[beside.length - 1];
      // a run that changes from bullets to numerals is two lists, not one
      let list = open[d] ?? (inside && last?.k === "list" ? last : undefined);
      if (!list || Boolean(list.n) !== Boolean(numbered)) {
        list = { k: "list", items: [], ...(numbered ? { n: true } : null), ...(d && !inside ? { in: true } : null) };
        beside.push(list);
      }
      open = open.slice(0, d);
      open[d] = list;
      list.items.push(spans(line.slice(bullet[0].length)));
      continue;
    }

    const quoted = MARK.quote.exec(line);
    if (quoted) {
      flushPara();
      flushList();
      quote.push(line.slice(quoted[0].length));
      continue;
    }

    if (IMAGE.test(line)) {
      let rest = line;
      for (let img = IMAGE.exec(rest); img; img = IMAGE.exec(rest)) {
        const before = rest.slice(0, img.index).trim();
        if (before) para.push(before);
        flushAll();
        out.push(imageBlock(img[2], img[1], img[3], resolve, sizeIn(img)));
        rest = rest.slice(img.index + img[0].length);
      }
      const after = rest.trim();
      if (after) para.push(after);
      continue;
    }

    flushList();
    flushQuote();
    para.push(line);
  }

  flushAll();
  return out;
}

/** Words in a source, for reading time at 200 wpm. Maths counts as the words it reads as. */
export const words = (text: string) =>
  text
    .replace(/\$\$?([^$]*)\$\$?/g, (_, src: string) => ` ${latexToText(src)} `)
    .trim()
    .split(/\s+/)
    .filter(Boolean).length;

/** Minutes to read so many words, never less than one. */
export const minutesFor = (count: number) => Math.max(1, Math.round(count / 200));

/**
 * The first block that reads as words, as spans to set on one line: a
 * paragraph, a quote, a heading, a list's first item, or a formula set inline.
 * The breaks a writer typed read as spaces; code and pictures are passed over.
 */
export function lineOf(blocks: Block[]): Span[] {
  const flat = (s: Span[]) => s.map((x) => (x.x || x.c ? x : { ...x, t: x.t.replace(/\s+/g, " ") }));
  for (const b of blocks) {
    if (b.k === "p" || b.k === "quote") return flat(b.s);
    if (b.k === "h") return flat(spans(b.t));
    if (b.k === "list" && b.items.length) return flat(b.items[0]);
    if (b.k === "math") return [{ t: b.t, x: true }];
  }
  return [];
}

/** The opening words of the first paragraph, as the line a list shows under a title. */
export function excerpt(blocks: Block[], max = 180): string {
  const first = blocks.find((b) => b.k === "p");
  const text = first && first.k === "p" ? first.s.map((s) => (s.m ? `@${s.m}` : s.x ? latexToText(s.t) : s.t)).join("") : "";
  // one line under a title: the breaks a writer typed read as spaces here
  const line = text.replace(/\s+/g, " ");
  return line.length <= max ? line : `${line.slice(0, max).replace(/\s+\S*$/, "")}…`;
}
