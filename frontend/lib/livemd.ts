/**
 * The live editor's renderer: one Markdown block drawn as editable, styled text.
 *
 * Its one rule is that the text in the element is the source, character for
 * character. Nothing is hidden from the DOM or rewritten: a heading's `## `, a
 * list's `- `, the `**` round a bold word are all there, wrapped in `.mk` so
 * they print dimmed, and the words between them are set bold, italic, as code
 * or as a link. Because text and source agree, a caret offset is simply a
 * count of characters, and the block can be drawn again after every keystroke
 * without the caret moving — which is what makes `# ` turn into a heading the
 * instant the space is typed, and back into text when it is deleted.
 *
 * Lines the caret is not on hide their marks with CSS (`[data-on]` marks the
 * caret's lines) and show formulas set, the way Obsidian's live preview does.
 * A set formula is a widget outside the text: `contenteditable=false`, marked
 * `data-w`, and never read.
 */
import { INLINE, MARK, safeHref } from "./markdown";
import { parseMath, latexToText, type MathNode } from "./math";

type LineKind = "p" | "h2" | "h3" | "h4" | "li" | "ol" | "quote" | "fence" | "code" | "math" | "table";

const { heading: HEAD, bullet: BULLET, number: NUMBER, quote: QUOTE, fence: FENCE, tableRule: TABLE_RULE } = MARK;

/**
 * What each line of a block is, read the way the page's parser reads it:
 * `#`…`###` then a space is a heading (h2…h4, since the page has its own h1),
 * a fence opens code that runs to the next fence, `$$` opens display maths.
 */
function lineKinds(src: string): LineKind[] {
  const lines = src.split("\n");
  const table = lines.length > 1 && lines[0].includes("|") && TABLE_RULE.test(lines[1] ?? "");
  const out: LineKind[] = [];
  let inCode = false;
  let inMath = false;

  for (const line of lines) {
    const t = line.trim();
    if (inCode) {
      out.push(FENCE.test(line) ? "fence" : "code");
      if (FENCE.test(line)) inCode = false;
      continue;
    }
    if (inMath) {
      out.push(line.includes("$$") ? "fence" : "math");
      if (line.includes("$$")) inMath = false;
      continue;
    }
    if (FENCE.test(line)) {
      out.push("fence");
      inCode = true;
      continue;
    }
    if (t.startsWith("$$")) {
      const one = /^\$\$.+\$\$$/.test(t);
      out.push(one ? "math" : "fence");
      inMath = !one;
      continue;
    }
    if (table) {
      out.push("table");
      continue;
    }
    const h = HEAD.exec(line);
    if (h) out.push((["h2", "h3", "h4"] as const)[h[1].length - 1]);
    else if (NUMBER.test(line)) out.push("ol");
    else if (BULLET.test(line)) out.push("li");
    else if (QUOTE.test(line)) out.push("quote");
    else out.push("p");
  }
  return out;
}

/** The marker a line of this kind opens with, as typed. */
function markerOf(line: string, kind: LineKind): string {
  const re = kind.startsWith("h") ? HEAD : kind === "ol" ? NUMBER : kind === "li" ? BULLET : kind === "quote" ? QUOTE : null;
  return re?.exec(line)?.[0] ?? "";
}

/* -------------------------------------------------------------- drawing */

const node = (tag: string, cls?: string, text?: string) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text) e.textContent = text;
  return e;
};

/** A mark's own characters: `**`, `` ` ``, `## `, `](url)`. Dimmed, and hidden off the caret's line. */
const mark = (text: string) => node("span", "mk", text);

/** The inline marks of one run of text, drawn round the words they mark. */
function inline(parent: HTMLElement, text: string) {
  let at = 0;
  for (const m of text.matchAll(INLINE)) {
    const i = m.index ?? 0;
    const tok = m[0];
    if (i > at) parent.append(text.slice(at, i));
    at = i + tok.length;

    const wrap = (open: string, close: string, tag: string, cls?: string) => {
      parent.append(mark(open), node(tag, cls, tok.slice(open.length, tok.length - close.length)), mark(close));
    };

    if (tok.startsWith("`")) wrap("`", "`", "code", "code-in");
    else if (tok.startsWith("**") || tok.startsWith("__")) wrap(tok.slice(0, 2), tok.slice(0, 2), "strong");
    else if (tok.startsWith("*")) wrap("*", "*", "em");
    else if (tok.startsWith("$")) {
      wrap("$", "$", "span", "lv-mx");
      parent.append(widget(tok.slice(1, -1), false));
    } else if (tok.startsWith("[")) {
      const split = tok.indexOf("](");
      const href = tok.slice(split + 2, -1);
      if (safeHref(href)) {
        parent.append(mark("["), node("span", "lv-a", tok.slice(1, split)), mark(tok.slice(split)));
      } else parent.append(tok);
    } else parent.append(node("span", "mention", tok));
  }
  if (at < text.length) parent.append(text.slice(at));
}

/** Draws `src` into `el`, replacing what was there. */
export function paintLive(el: HTMLElement, src: string) {
  const kinds = lineKinds(src);
  el.replaceChildren();
  el.toggleAttribute("data-empty", src === "");

  src.split("\n").forEach((line, i) => {
    const kind = kinds[i];
    const div = node("div", "lv");
    div.dataset.k = kind;

    if (kind === "fence" || kind === "code" || kind === "table" || (kind === "math" && !line.trim().startsWith("$$"))) {
      if (line) div.append(line);
    } else if (kind === "math") {
      // `$$x$$` on a line of its own: its dollars are marks, and off the caret's line it is set
      const lead = line.indexOf("$$");
      const tail = line.lastIndexOf("$$");
      if (lead > 0) div.append(line.slice(0, lead));
      div.append(mark("$$"), node("span", "lv-mx", line.slice(lead + 2, tail)), mark("$$"));
      if (tail + 2 < line.length) div.append(line.slice(tail + 2));
      div.append(widget(line.slice(lead + 2, tail), true));
    } else {
      const mk = markerOf(line, kind);
      if (mk) {
        div.dataset.mk = mk.trim();
        div.append(mark(mk));
      }
      inline(div, line.slice(mk.length));
    }

    // an empty line needs something to hold its height and take the caret
    if (!div.firstChild) div.append(document.createElement("br"));
    el.append(div);
  });
}

/* --------------------------------------------------------------- maths */

const TALL = (nodes: MathNode[]): boolean =>
  nodes.some(
    (n) =>
      n.k === "frac" ||
      n.k === "sqrt" ||
      (n.k === "sym" && Boolean(n.big)) ||
      (n.k === "fence" && TALL(n.body)) ||
      (n.k === "script" && TALL([n.base])),
  );

/** A formula set as the page's `<Math>` sets it — the same elements and classes, built without React. */
function mathInto(parent: HTMLElement, nodes: MathNode[], display: boolean) {
  nodes.forEach((n, i) => mathNode(parent, n, display, i === 0));
}

function mathNode(parent: HTMLElement, n: MathNode, display: boolean, first: boolean) {
  const add = (tag: string, cls: string, text?: string) => {
    const e = node(tag, cls, text);
    parent.append(e);
    return e;
  };
  switch (n.k) {
    case "var":
      add("span", "mth__v", n.t);
      return;
    case "num":
      add("span", "mth__n", n.t);
      return;
    case "txt":
      add("span", "mth__t", n.t);
      return;
    case "sym": {
      const e = add("span", "mth__s", n.t);
      if (!first && n.sp) e.dataset.sp = n.sp;
      if (n.big) e.dataset.big = "";
      return;
    }
    case "space": {
      const e = add("span", "mth__sp");
      if (n.wide) e.dataset.wide = "";
      return;
    }
    case "frac": {
      const e = add("span", "mth__frac");
      mathInto(e.appendChild(node("span", "mth__num")), n.num, false);
      mathInto(e.appendChild(node("span", "mth__den")), n.den, false);
      return;
    }
    case "sqrt": {
      const e = add("span", "mth__sqrt");
      e.append(node("span", "mth__rad", "√"));
      mathInto(e.appendChild(node("span", "mth__under")), n.body, false);
      return;
    }
    case "fence": {
      const e = add("span", "mth__fen");
      if (TALL(n.body)) e.dataset.tall = "";
      if (n.open) e.append(node("span", "mth__d", n.open));
      mathInto(e, n.body, display);
      if (n.close) e.append(node("span", "mth__d", n.close));
      return;
    }
    case "script": {
      if (display && n.base.k === "sym" && n.base.big) {
        const e = add("span", "mth__lim");
        if (n.sup) mathInto(e.appendChild(node("span", "mth__edge")), n.sup, false);
        mathNode(e, n.base, display, first);
        if (n.sub) mathInto(e.appendChild(node("span", "mth__edge")), n.sub, false);
        return;
      }
      mathNode(parent, n.base, display, first);
      if (n.sup && n.sub) {
        const ss = add("span", "mth__ss");
        mathInto(ss.appendChild(node("span")), n.sup, false);
        mathInto(ss.appendChild(node("span")), n.sub, false);
        return;
      }
      if (n.sup) mathInto(add("sup", "mth__up"), n.sup, false);
      if (n.sub) mathInto(add("sub", "mth__lo"), n.sub, false);
      return;
    }
  }
}

/** A set formula beside its source, shown off the caret's line. Outside the text, so it is never read. */
function widget(src: string, display: boolean) {
  const w = node("span", "lv-w");
  w.contentEditable = "false";
  w.dataset.w = "";
  const m = w.appendChild(node("span", "mth"));
  if (display) m.dataset.display = "";
  m.setAttribute("role", "math");
  m.setAttribute("aria-label", latexToText(src));
  mathInto(m, parseMath(src), display);
  return w;
}

/* ------------------------------------------------------------- reading */

/** The element's lines. Anything a browser left loose between them reads as a line of its own. */
function linesOf(el: HTMLElement): Node[][] {
  const out: Node[][] = [];
  let loose: Node[] = [];
  el.childNodes.forEach((c) => {
    if (c.nodeType === Node.ELEMENT_NODE && (c as HTMLElement).tagName === "DIV") {
      if (loose.length) out.push(loose);
      loose = [];
      out.push([c]);
    } else loose.push(c);
  });
  if (loose.length) out.push(loose);
  return out;
}

const isWidget = (n: Node) => n.nodeType === Node.ELEMENT_NODE && (n as HTMLElement).dataset.w !== undefined;

/** A browser types a no-break space where a space would collapse; the source has a space. */
const clean = (s: string) => s.replaceAll(" ", " ");

/** The text of a node as source: widgets are not text, a `<br>` holding an empty line is nothing. */
function textOf(n: Node): string {
  if (n.nodeType === Node.TEXT_NODE) return clean((n as Text).data);
  if (isWidget(n) || n.nodeType !== Node.ELEMENT_NODE) return "";
  let s = "";
  n.childNodes.forEach((c) => (s += textOf(c)));
  return s;
}

export function readLive(el: HTMLElement): string {
  return linesOf(el)
    .map((nodes) => nodes.map(textOf).join(""))
    .join("\n");
}

/** Characters before (`node`, `offset`) inside `root`, or null if the point is not in it. */
function before(root: Node, target: Node, offset: number): number | null {
  let count = 0;
  const walk = (n: Node): boolean => {
    if (n === target) {
      if (n.nodeType === Node.TEXT_NODE) count += Math.min(offset, (n as Text).data.length);
      else for (let i = 0; i < offset && i < n.childNodes.length; i++) count += textOf(n.childNodes[i]).length;
      return true;
    }
    if (n.nodeType === Node.TEXT_NODE) {
      count += (n as Text).data.length;
      return false;
    }
    // a point inside a widget counts as the widget's edge
    if (isWidget(n)) return n.contains(target);
    for (const c of Array.from(n.childNodes)) if (walk(c)) return true;
    return false;
  };
  return walk(root) ? count : null;
}

/** A DOM point as a source offset: lines before it, each with its newline, then the characters before it on its line. */
function offsetOf(el: HTMLElement, target: Node, offset: number): number {
  const lines = linesOf(el);
  if (target === el) {
    // between lines: the start of the line at `offset`
    let pos = 0;
    let child = 0;
    for (const nodes of lines) {
      if (child >= offset) return pos;
      pos += nodes.map(textOf).join("").length + 1;
      child += nodes.length;
    }
    return Math.max(0, pos - 1);
  }
  let pos = 0;
  for (const nodes of lines) {
    let inLine = 0;
    for (const n of nodes) {
      const b = before(n, target, offset);
      if (b !== null) return pos + inLine + b;
      inLine += textOf(n).length;
    }
    pos += inLine + 1;
  }
  return Math.max(0, pos - 1);
}

/** The selection in `el` as source offsets, or null when it is elsewhere. */
export function selectionOf(el: HTMLElement): { start: number; end: number } | null {
  const sel = window.getSelection();
  if (!sel || sel.rangeCount === 0 || !el.contains(sel.anchorNode)) return null;
  const r = sel.getRangeAt(0);
  const start = offsetOf(el, r.startContainer, r.startOffset);
  return { start, end: r.collapsed ? start : offsetOf(el, r.endContainer, r.endOffset) };
}

/* ------------------------------------------------------------- placing */

/**
 * The DOM point for source offset `pos`. On a boundary between two text
 * nodes the later one is taken, so the caret after `# ` sits in the heading's
 * words, not in its marker; a line with no text takes the caret itself.
 */
function pointOf(el: HTMLElement, pos: number): [Node, number] {
  const lines = linesOf(el);
  let rest = pos;
  for (const nodes of lines) {
    const len = nodes.map(textOf).join("").length;
    if (rest <= len) {
      const texts: Text[] = [];
      const collect = (n: Node) => {
        if (n.nodeType === Node.TEXT_NODE) texts.push(n as Text);
        else if (!isWidget(n)) n.childNodes.forEach(collect);
      };
      nodes.forEach(collect);
      for (let i = 0; i < texts.length; i++) {
        const l = texts[i].data.length;
        if (rest < l || (rest === l && !texts[i + 1])) return [texts[i], rest];
        rest -= l;
      }
      return [nodes[0], 0];
    }
    rest -= len + 1;
  }
  const last = el.lastChild ?? el;
  return [last, last.nodeType === Node.TEXT_NODE ? (last as Text).data.length : last.childNodes.length];
}

export function placeLive(el: HTMLElement, start: number, end = start) {
  const sel = window.getSelection();
  if (!sel) return;
  // the marks first: a caret put inside a hidden mark (just after a typed `>`,
  // `# ` or `- `) is moved by WebKit to the line's start, and what is typed
  // next lands before the mark
  showMarks(el, start, end);
  const r = document.createRange();
  const [a, ao] = pointOf(el, start);
  r.setStart(a, ao);
  if (end !== start) {
    const [b, bo] = pointOf(el, end);
    r.setEnd(b, bo);
  }
  sel.removeAllRanges();
  sel.addRange(r);
}

/** Marks the lines the selection touches, which show their marks; every other line reads as the page. */
export function showMarks(el: HTMLElement, start: number, end = start) {
  let pos = 0;
  el.querySelectorAll<HTMLElement>(":scope > .lv").forEach((div) => {
    const len = textOf(div).length;
    div.toggleAttribute("data-on", end >= pos && start <= pos + len);
    pos += len + 1;
  });
}
