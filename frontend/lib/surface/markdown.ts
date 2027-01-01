/**
 * The Markdown editor's surface. The text is plain Markdown; a line the caret
 * is on is drawn as it is typed, with its marks dimmed beside the words, and
 * every other line as it reads, the way Obsidian's live preview does. A table,
 * a picture, code or display maths reads as one thing until the caret is in it.
 */
import { INLINE, MARK, codeFence, listDepth, pictureIn, resizePicture, safeHref, type Size } from "../markdown";
import { breakAt, enterAt, kindOf, sourceOffset, type Kind } from "../mdblocks";
import { applyTool, SHORTCUT, type Tool } from "../mdedit";
import { blockLines, lineKinds, markerOf, type LineKind } from "../mdlines";
import { copied, countedOn, ENOUGH, pasted, tabAt, untypeMarker } from "../mdlist";
import { inEmptyPair, typeDollar, untypeDollar, withoutPartner } from "../mdpairs";
import { renderMath } from "../tex";
import { stand } from "./geometry";
import { Surface, type Drawn, type Hooks, type Key, type Row } from "./surface";
import type { How } from "./history";
import { applied, difference, lineEnd, lineStart, rowOf, type Edit } from "./text";

/** A block drawn as it reads: the host draws the page's own version of `src` into `el`. */
export type Port = { el: HTMLElement; src: string; picture?: boolean };

type Block = { kind: Kind; first: number; last: number; from: number; to: number };
type Read = { lines: string[]; starts: number[]; kinds: LineKind[]; depths: number[]; blocks: Block[]; blockOf: (Block | undefined)[] };

/** Drawn as one thing while the caret is elsewhere. */
const WHOLE = new Set<Kind>(["code", "math", "table"]);
/** A block the caret can simply carry on in; after anything else a new one starts. */
const CONTINUES = new Set<Kind>(["p", "list", "olist", "quote"]);
/** Set apart from what is around them by a little more. */
const APART = new Set<Kind>(["quote", "code", "math", "table"]);
/** What closes with a line of its own, which text run onto it would break. */
const CLOSED = new Set<LineKind>(["fence", "code", "math", "table"]);
const NAME: Partial<Record<Kind, string>> = { code: "code block", math: "formula", table: "table" };

function read(src: string): Read {
  const lines = src.split("\n");
  const starts: number[] = [];
  let at = 0;
  for (const l of lines) {
    starts.push(at);
    at += l.length + 1;
  }
  const kinds: LineKind[] = lines.map(() => "p");
  const depths: number[] = lines.map(() => 0);
  const blockOf: (Block | undefined)[] = lines.map(() => undefined);
  const blocks = blockLines(lines).map(([first, last]) => {
    const text = lines.slice(first, last + 1).join("\n");
    const block: Block = { kind: kindOf(text), first, last, from: starts[first], to: starts[last] + lines[last].length };
    let depth = listDepth();
    lineKinds(text).forEach((k, i) => {
      kinds[first + i] = k;
      blockOf[first + i] = block;
      if (k === "li" || k === "ol") depths[first + i] = depth(lines[first + i]);
      else depth = listDepth();
    });
    return block;
  });
  return { lines, starts, kinds, depths, blocks, blockOf };
}

/** The room the page leaves between two blocks: its own rhythm (.rt). */
function between(above: Kind, below: Kind): number {
  if (above.startsWith("h")) return 10;
  if (below === "h2") return 30;
  if (below === "h3") return 24;
  if (below === "h4") return 20;
  return APART.has(above) || APART.has(below) ? 18 : 14;
}

/** The room each line has: over it, or, for a blank one, its whole height; null for a blank one that is a line of its own. */
function room({ lines, blocks, blockOf }: Read): (number | null)[] {
  let above: Kind | null = null;
  let passed = 0;
  return lines.map((_, i) => {
    const block = blockOf[i];
    const first = !!blockOf[i - 1];
    if (!block) {
      const next = blocks.at(passed);
      // after the last block, the first of several is the gap before what is being begun
      if (!above || !(next || (first && i + 1 < lines.length))) return null;
      return first ? between(above, next?.kind ?? "p") : 0;
    }
    if (i !== block.first) return 0;
    // a block with no blank line before it still has its room
    const over = first && above ? between(above, block.kind) : 0;
    above = block.kind;
    passed++;
    return over;
  });
}

export class MarkdownSurface extends Surface {
  private last: { src: string; read: Read } | null = null;
  /** where a dollar's partner has just been written, not the writer's until something is between them */
  private pair: number | null = null;

  constructor(
    root: HTMLElement,
    caret: HTMLElement,
    hooks: Hooks,
    private how: {
      /** every line as it is typed, wherever the caret is */
      source?: boolean;
      /** says which blocks are the host's to draw, whenever they change */
      ports?: (ports: Port[]) => void;
    } = {},
  ) {
    super(root, caret, hooks);
  }

  /** The text as it reads now: a pair of dollars with nothing in it yet is only the one that was typed. */
  private get now(): Read {
    const { head } = this.sel;
    const src = withoutPartner(this.text, this.collapsed && inEmptyPair(this.text, head) ? head : null);
    if (this.last?.src !== src) this.last = { src, read: read(src) };
    return this.last.read;
  }

  private lineOf(at: number) {
    return rowOf(this.text, at);
  }

  /** The block the caret is in, as text and where it starts, or null on a blank line between two. */
  private get block() {
    const line = this.lineOf(this.sel.head);
    const b = this.now.blockOf[line];
    if (!b) return null;
    const from = b.from;
    // a pair being written is a character longer than it reads
    const to = lineEnd(this.text, this.text.split("\n").slice(0, b.last).reduce((n, l) => n + l.length + 1, 0));
    return { kind: b.kind, from, to, text: this.text.slice(from, to) };
  }

  /** What the caret is in, for the toolbar; null while the focus is elsewhere. */
  get kind(): Kind | null {
    return this.focused ? (this.block?.kind ?? "p") : null;
  }

  /* ------------------------------------------------------------- drawing */

  private touched(from: number, to: number) {
    if (this.how.source) return true;
    return !!this.shown && Math.max(this.shown.anchor, this.shown.head) >= from && Math.min(this.shown.anchor, this.shown.head) <= to;
  }

  /** Whether the selection is in `from`…`to` and nowhere else. */
  private within(from: number, to: number) {
    return !this.how.source && Math.min(this.sel.anchor, this.sel.head) >= from && Math.max(this.sel.anchor, this.sel.head) <= to;
  }

  /**
   * The text as it will read once something is on the blank line the caret is
   * on. That line has its room from the start, so the first letter moves nothing.
   */
  private get begun(): Read {
    const { now, shown } = this;
    if (!shown || shown.anchor !== shown.head) return now;
    const at = this.lineOf(shown.head);
    return now.blockOf[at] ? now : read(now.lines.map((l, i) => (i === at ? `${l}x` : l)).join("\n"));
  }

  protected rows(): Row[] {
    const { kinds, depths, blockOf } = this.now;
    const lines = this.text.split("\n");
    const begun = this.how.source ? null : this.begun;
    const rooms = begun && room(begun);
    const out: Row[] = [];
    let at = 0;

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      const from = at;
      at += line.length + 1;
      const block = blockOf[i];
      if (!block) {
        const gap = rooms && !this.touched(from, from + line.length) ? rooms[i] : null;
        const over = begun?.blockOf[i] ? (rooms![i] ?? 0) : 0;
        out.push({ sig: `gap ${gap} ${over} ${line}`, text: line, gap: gap !== null, make: () => blank(line, gap, over) });
        continue;
      }

      const over = rooms?.[i] ?? 0;
      const src = lines.slice(block.first, block.last + 1).join("\n");
      const picture = i === block.first && block.first === block.last && !!pictureIn(src);
      const open = this.touched(from, from + line.length);

      if (i === block.first && (WHOLE.has(block.kind) || picture) && !this.touched(from, from + src.length)) {
        out.push({ sig: `whole ${over} ${src}`, text: src, whole: true, make: () => whole(block.kind, over) });
        at = from + src.length + 1;
        i = block.last;
        continue;
      }
      const kind = kinds[i];
      const shown = WHOLE.has(block.kind) || open;
      const edge = WHOLE.has(block.kind) ? { first: i === block.first, last: i === block.last } : {};
      out.push({ sig: `${kind} ${edge.first} ${edge.last} ${depths[i]} ${shown} ${over} ${line}`, text: line, make: () => draw(line, kind, depths[i], shown, over, edge) });
      if (picture && this.within(from, from + line.length)) out.push({ sig: "picture", text: null, make: panel });
    }
    return out;
  }

  draw() {
    // the partner of a dollar nothing was put after goes when the caret does
    const { pair } = this;
    if (pair !== null && (!this.focused || this.lineOf(this.sel.head) !== this.lineOf(pair) || !this.collapsed)) {
      this.pair = null;
      if (inEmptyPair(this.text, pair)) {
        const past = (at: number) => at - Number(at > pair);
        return this.edit({ from: pair, to: pair + 1, text: "", select: [past(this.sel.anchor), past(this.sel.head)] });
      }
    }
    super.draw();
    this.how.ports?.(this.drawnRows.flatMap((d): Port[] => {
      if (d.whole) return [{ el: d.el, src: d.text! }];
      return d.text === null ? [{ el: d.el, src: this.block?.text ?? "", picture: true }] : [];
    }));
  }

  protected opened(row: Drawn) {
    return row.el.hasAttribute("data-on");
  }

  protected inside(row: Drawn, x: number, y: number) {
    const src = row.text!;
    const hit = under(x, y);
    if (!hit || !row.el.contains(hit.node)) return row.from + src.length;
    const range = document.createRange();
    range.setStart(row.el, 0);
    range.setEnd(hit.node, hit.offset);
    return row.from + sourceOffset(src, range.toString().length);
  }

  /** No caret goes before an item's marker: the list is changed from its words. */
  protected hold(at: number) {
    const kind = this.now.kinds[this.lineOf(at)];
    return kind === "li" || kind === "ol" ? Math.max(at, this.words(at)) : at;
  }

  protected words(at: number) {
    const line = this.lineOf(at);
    return lineStart(this.text, at) + markerOf(this.now.lines[line], this.now.kinds[line]).length;
  }

  /** The indent of an item inside another. */
  protected unseen(row: Drawn) {
    return this.now.depths[this.lineOf(row.from)] > 0 ? /^\s*/.exec(row.text!)![0].length : 0;
  }

  /** A change that makes or unmakes an item has the numerals after it follow. */
  edit(e: Edit | null, how?: How) {
    if (!e || this.locked || this.text.slice(e.from, e.to) === e.text) return super.edit(e, how);
    const was = this.now;
    const src = applied(this.text, e);
    const is = read(src);
    this.last = { src, read: is };
    const same = is.kinds.length === was.kinds.length && is.kinds.every((k, i) => k === was.kinds[i] && is.depths[i] === was.depths[i]);
    super.edit(same || !is.kinds.includes("ol") ? e : countedOn(this.text, e), how);
  }

  /* ---------------------------------------------------------------- keys */

  key(e: Key): boolean {
    const tool = (e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey && !this.busy(e) ? SHORTCUT[e.key.toLowerCase()] : undefined;
    if (!tool) return super.key(e);
    e.preventDefault();
    this.tool(tool);
    return true;
  }

  /** What a tool of the toolbar does, where the caret is, or at the end of a text nobody has been in. */
  tool(tool: Tool) {
    if (!this.visited) this.carryOn();
    this.focus();
    this.edit(applyTool(tool, { value: this.text, start: this.from, end: this.to }));
  }

  protected typing(text: string) {
    const { head } = this.sel;
    // one space after a marker is all it takes: more would be there and not be seen
    if (text === " " && head === this.words(head) && /[^\S\n]/.test(this.text[head - 1] ?? "") && this.now.kinds[this.lineOf(head)] !== "p") return this.still(ENOUGH);
    const e = text === "$" ? typeDollar(this.text, head) : null;
    if (e?.text === "$$") this.pair = e.select[0];
    return e;
  }

  /** An edit that changes nothing, and why. */
  private still(why: string, at = this.sel.head): Edit {
    return { from: at, to: at, text: "", select: [at, at], why };
  }

  /** Why a line cannot have the text of the next run on to it, where it cannot. */
  private seam(line: number): string {
    const { kinds, blockOf } = this.now;
    const [a, b] = [blockOf[line], blockOf[line + 1]];
    if (!a || !b) return "";
    if (a !== b) return CLOSED.has(kinds[line]) ? `a ${NAME[a.kind]} ends on its own line` : CLOSED.has(kinds[line + 1]) ? `a ${NAME[b.kind]} starts on its own line` : "";
    return a.kind === "code" && (kinds[line] === "fence" || kinds[line + 1] === "fence") ? "the edges of a code block are lines of their own" : "";
  }

  protected erasing(): Edit | null {
    const { head } = this.sel;
    const own = untypeDollar(this.text, head) ?? untypeMarker(this.text, head);
    if (own) return own;
    const line = this.lineOf(head);
    const { lines, blockOf } = this.now;
    if (head !== lineStart(this.text, head) || line === 0) return null;
    // a block of code or maths with nothing in it goes whole
    const b = blockOf[line];
    if (b && (b.kind === "code" || b.kind === "math") && line === b.first + 1 && line === b.last - 1 && lines[line].trim() === "") return { from: b.from, to: b.to, text: "", select: [b.from, b.from] };
    if (lines[line].trim() === "") return null;
    // text does not run onto the line that closes a block above it: the caret goes there
    const why = this.seam(line - 1);
    if (why) return this.still(why, blockOf[line - 1] === b ? head : head - 1);
    return lines[line - 1].trim() ? this.joined(head - 1) : null;
  }

  protected joining(): Edit | null {
    const { head } = this.sel;
    const line = this.lineOf(head);
    const { lines } = this.now;
    if (!lines[line].trim() || !lines[line + 1]?.trim()) return null;
    const why = this.seam(line);
    return why ? this.still(why) : this.joined(head);
  }

  /** The line after the one that ends at `end` brought up to it, without its marker. */
  private joined(end: number): Edit {
    return { from: end, to: this.words(end + 1), text: "", select: [end, end] };
  }

  put(text: string) {
    return this.sewn(super.put(text));
  }

  protected cut(what: { from: number; to: number }) {
    return this.sewn(super.cut(what));
  }

  /** What is left of two lines with the end of one and the start of the next taken out is one line, with one marker. */
  private sewn(e: Edit): Edit {
    const { from, to, text } = e;
    if (from === to || to !== lineStart(this.text, to) || from === lineStart(this.text, from) || text.endsWith("\n")) return e;
    // the edge of a block stays on its own line
    return { ...e, to: this.now.kinds[this.lineOf(to)] === "fence" ? to - 1 : this.words(to) };
  }

  protected paste(text: string) {
    this.edit((this.collapsed && pasted(this.text, this.sel.head, text)) || this.put(text));
  }

  protected newline(shift: boolean): Edit | null {
    if (!this.collapsed) return this.after(this.put(""), () => this.newline(shift));
    const { head } = this.sel;
    const line = this.lineOf(head);
    const start = lineStart(this.text, head);
    const words = this.words(head);
    const kind = this.now.kinds[line];
    // before the first word of an item it opens one above, and before a heading's a line
    if (start < words && head <= words && this.text.slice(words, lineEnd(this.text, head)).trim() && (kind.startsWith("h") || !shift)) {
      const text = (kind.startsWith("h") || head === start ? "" : this.text.slice(start, words)) + "\n";
      return { from: start, to: start, text, select: [head + text.length, head + text.length] };
    }
    const b = this.block;
    if (!b) return this.put("\n");
    const at = head - b.from;
    const act = shift ? breakAt(b.text, at) : enterAt(b.text, at);
    if (act.k === "newline") return this.put("\n");
    if (act.k === "edit") {
      const { from, to, text, select } = act.edit;
      return { from: b.from + from, to: b.from + to, text, select: [b.from + select[0], b.from + select[1]] };
    }
    const before = act.before ? `${act.before}\n\n` : "";
    return { from: b.from, to: b.to, text: before + act.after, select: [b.from + before.length, b.from + before.length] };
  }

  /** Two edits as one: `first`, then what `next` says of the text it leaves. */
  private after(first: Edit, next: () => Edit | null): Edit {
    const { text, sel } = this;
    this.text = applied(text, first);
    const at = this.hold(first.select[1]);
    this.sel = { anchor: at, head: at };
    const then = next();
    const e = then && countedOn(this.text, then);
    const done = e && { ...difference(text, applied(this.text, e)), select: e.select };
    this.text = text;
    this.sel = sel;
    return done ?? first;
  }

  protected tab(by: 1 | -1) {
    return tabAt(this.text, this.from, this.to, by);
  }

  protected taken() {
    const what = super.taken();
    if (!what) return null;
    const text = copied(this.text, what.from, what.to);
    return { from: what.to - text.length, to: what.to, text };
  }

  /* ------------------------------------------------------------- the end */

  /** Opens the end of the text: the last block, or a new one after it where the last is not one to go on in. */
  carryOn() {
    const last = this.now.blocks.at(-1);
    const end = this.text.length;
    if (last?.to === end && (!CONTINUES.has(last.kind) || pictureIn(this.text.slice(last.from)))) this.edit({ from: end, to: end, text: "\n\n", select: [end + 2, end + 2] });
    else this.select(end);
    this.focus();
  }

  protected below() {
    this.carryOn();
  }

  /**
   * Pictures, each a block of its own: where the caret is in a paragraph, after
   * any other block, or at the end of a text nobody is in. One is left open, to
   * be given its size; the caret goes on under several.
   */
  place(refs: string[]) {
    const b = this.visited ? this.block : null;
    const at = !this.visited ? this.text.length : b && b.kind !== "p" ? b.to : this.sel.head;
    const head = this.text.slice(0, at).trimEnd();
    const rest = this.text.slice(at).trimStart();
    const lead = head ? "\n\n" : "";
    const body = refs.join("\n\n");
    const one = refs.length === 1;
    const text = lead + body + (rest || !one ? "\n\n" : "");
    const caret = head.length + lead.length + body.length + (one ? 0 : 2);
    this.edit({ from: head.length, to: this.text.length - rest.length, text, select: [caret, caret] });
  }

  /** The picture the caret is on is given a size. The focus stays in the field it is typed in. */
  resize(size: Size) {
    const b = this.block;
    if (!b) return;
    const text = resizePicture(b.text, size);
    this.edit({ from: b.from, to: b.to, text, select: [b.from + text.length, b.from + text.length] });
  }
}

/* ------------------------------------------------------------- drawing a row */

const make = (tag: string, cls?: string, text?: string) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text) e.textContent = text;
  return e;
};

/** A mark's own characters: `**`, `` ` ``, `## `, `](url)`. Dimmed on a line being typed, and only counted on one that reads. */
const mark = (text: string, shown: boolean) => (shown ? make("span", "mk", text) : stand(make("span"), text.length));

/** A formula, set. */
function set(src: string, chars: number) {
  const el = make("span", "mth");
  // KaTeX's markup: it escapes what was typed and lets nothing through as a link
  el.innerHTML = renderMath(src, false);
  return stand(el, chars);
}

/** One run of text, its marks drawn round the words they mark. */
function inline(into: HTMLElement, text: string, shown: boolean) {
  let at = 0;
  for (const m of text.matchAll(INLINE)) {
    const tok = m[0];
    if (m.index > at) into.append(text.slice(at, m.index));
    at = m.index + tok.length;
    const wrap = (n: number, tag: string, cls?: string) =>
      into.append(mark(tok.slice(0, n), shown), make(tag, cls, tok.slice(n, -n)), mark(tok.slice(-n), shown));
    // what bold or italic is put round has marks of its own, as on the page
    const around = (n: number, tag: string) => {
      const el = make(tag);
      inline(el, tok.slice(n, -n), shown);
      into.append(mark(tok.slice(0, n), shown), el, mark(tok.slice(-n), shown));
    };

    if (tok.startsWith("`")) wrap(codeFence(tok).length, "code", "code-in");
    else if (tok.startsWith("**") || tok.startsWith("__")) around(2, "strong");
    else if (tok.startsWith("*")) around(1, "em");
    else if (tok.startsWith("$")) {
      if (shown) wrap(1, "span", "lv-mx");
      else into.append(set(tok.slice(1, -1), tok.length));
    } else if (tok.startsWith("[")) {
      const split = tok.indexOf("](");
      if (safeHref(tok.slice(split + 2, -1))) into.append(mark("[", shown), make("span", "lv-a", tok.slice(1, split)), mark(tok.slice(split), shown));
      else into.append(tok);
    } else into.append(make("span", "mention", tok));
  }
  if (at < text.length) into.append(text.slice(at));
}

/** What a line or a block is drawn in, `over` pixels further down than it would be. */
function row(kind: string, over = 0) {
  const el = make("div", "lv");
  el.dataset.k = kind;
  if (over) el.style.marginTop = `${over}px`;
  return el;
}

/** A line of text, as it is typed (`shown`) or as it reads. */
function draw(line: string, kind: LineKind, depth: number, shown: boolean, over: number, edge: { first?: boolean; last?: boolean }) {
  const el = row(kind, over);
  el.toggleAttribute("data-on", shown);
  el.toggleAttribute("data-first", !!edge.first);
  el.toggleAttribute("data-last", !!edge.last);
  if (kind === "fence" || kind === "code" || kind === "table" || (kind === "math" && !MARK.mathLine.test(line))) el.append(line);
  else if (kind === "math") {
    const lead = line.indexOf("$$");
    const tail = line.lastIndexOf("$$");
    el.append(line.slice(0, lead), mark("$$", true), make("span", "lv-mx", line.slice(lead + 2, tail)), mark("$$", true), line.slice(tail + 2));
  } else {
    const mk = markerOf(line, kind);
    // the indent of an item inside another is drawn as the gutters it goes in by
    const pad = depth > 0 ? mk.length - mk.trimStart().length : 0;
    if (pad) {
      el.style.setProperty("--d", String(depth));
      el.append(stand(make("span"), pad));
    }
    if (mk) {
      el.dataset.mk = mk.trim();
      const sign = mark(mk.slice(pad), shown);
      if (shown && (kind === "li" || kind === "ol")) {
        // the spaces after it share the one gap, so however many there are it stays where it is
        const air = mk.length - mk.trimEnd().length;
        const gap = make("span", undefined, " ".repeat(air));
        gap.style.setProperty("--s", String(air));
        sign.classList.add("lv-n");
        sign.replaceChildren(mk.slice(pad, -air), gap);
      }
      el.append(sign);
    }
    inline(el, line.slice(mk.length), shown);
  }
  // an empty line needs something to hold its height
  if (!el.textContent) el.append(document.createElement("br"));
  return el;
}

/** A blank line: `gap` pixels of the page's own room between two blocks, or, where it is being written on, a whole line. */
function blank(line: string, gap: number | null, over: number) {
  const el = row("p", over);
  if (gap !== null) {
    el.dataset.gap = "";
    el.style.height = `${gap}px`;
  } else el.toggleAttribute("data-on", true);
  el.append(line || document.createElement("br"));
  return el;
}

function whole(kind: Kind, over: number) {
  const el = row(kind, over);
  el.dataset.whole = "";
  el.contentEditable = "false";
  return el;
}

function panel() {
  const el = make("div", "mde__pic");
  el.contentEditable = "false";
  return el;
}

/** The text node and offset under a point, in whichever form this browser offers. */
function under(x: number, y: number): { node: Node; offset: number } | null {
  const doc = document as Document & {
    caretPositionFromPoint?: (x: number, y: number) => { offsetNode: Node; offset: number } | null;
  };
  const pos = doc.caretPositionFromPoint?.(x, y);
  if (pos) return { node: pos.offsetNode, offset: pos.offset };
  const range = document.caretRangeFromPoint?.(x, y);
  return range ? { node: range.startContainer, offset: range.startOffset } : null;
}
