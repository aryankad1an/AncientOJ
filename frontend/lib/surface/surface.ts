/**
 * The editing surface under every editor on the site. It holds the text and
 * the selection; the page is only a drawing of them. What the browser is left
 * with is telling it which keys, letters and compositions came in: it never
 * changes the text itself, never says where a click or an arrow lands, and
 * never draws the caret.
 *
 * An editor extends it and says how its text is drawn, row by row (`rows`),
 * and what its own keys do (`typing`, `erasing`, `newline`, `tab`…). Marks a
 * row does not show are not in the page at all, only counted (`stand`), so
 * there is nothing unseen for a caret to stop in.
 */
import { caretIn, charsBefore, linesIn, nearestIn, nearestLine, pointIn, type Box } from "./geometry";
import { History, keepUndo, takeUndo, type How } from "./history";
import { applied, difference, lineEnd, lineStart, mac, step, wordAt, wordStep, type Edit, type Sel } from "./text";

/** One row of the page: a line of the text, or several drawn as one thing. */
export type Row = {
  /** the same for two rows that would be drawn the same, so one already there is kept */
  sig: unknown;
  /** the text it draws; null for something that stands among the rows and is not text */
  text: string | null;
  /** drawn as it reads rather than as it is typed: no caret goes in until it is opened */
  whole?: boolean;
  make: () => HTMLElement;
};

export type Drawn = Row & { el: HTMLElement; from: number; to: number };

export type Hooks = {
  /** the text changed, and how */
  changed: (text: string, how: How | "undo") => void;
  /** anything was drawn again: the text, the selection or the focus may be new */
  drawn?: () => void;
  /** a key was pressed that does nothing here, and why; comes after `drawn` */
  blocked?: (why: string) => void;
  /** a paste the host would rather take itself, such as a picture */
  paste?: (data: DataTransfer) => boolean;
};

/** The parts of a key press it reads, from the page or from React. */
export type Key = Pick<KeyboardEvent, "key" | "code" | "shiftKey" | "metaKey" | "ctrlKey" | "altKey" | "keyCode"> & {
  isComposing?: boolean;
  preventDefault: () => void;
};

export abstract class Surface {
  text = "";
  sel: Sel = { anchor: 0, head: 0 };
  /** the focus is on it, or on a control standing among its rows */
  focused = false;
  /** why it cannot be written in, where it cannot */
  locked = "";

  protected drawnRows: Drawn[] = [];
  protected history = new History();
  /** the selection as the rows show it: it waits while the pointer is down, so nothing moves under it */
  protected shown: Sel | null = null;
  private side: 1 | -1 = 1;
  /** the column up and down keep to, on screen or, with nothing laid out, in characters */
  private goal: number | null = null;
  private entered = false;
  private held = false;
  private arriving = false;
  private composing = false;
  /** rows the browser has written in, which no longer hold what was drawn */
  private spoilt = new Set<Node>();
  private stop = new AbortController();
  private sizes = new ResizeObserver(() => this.paint());

  constructor(
    /** the editable element, whose children are all this surface's */
    readonly root: HTMLElement,
    /** the caret, beside `root` in a positioned box */
    private caret: HTMLElement,
    protected hooks: Hooks,
  ) {
    const on = <K extends keyof HTMLElementEventMap>(type: K, f: (e: HTMLElementEventMap[K]) => void) =>
      root.addEventListener(type, (e) => this.own(e) && f(e), { signal: this.stop.signal });
    on("mousedown", (e) => this.press(e));
    on("keypress", (e) => this.typed(e));
    on("beforeinput", (e) => this.before(e as InputEvent));
    on("input", () => this.composing ? this.paint() : this.readBack());
    on("compositionstart", () => { this.composing = true; });
    on("compositionend", () => { this.composing = false; this.readBack(); });
    on("copy", (e) => this.clip(e, false));
    on("cut", (e) => this.clip(e, true));
    on("paste", (e) => {
      e.preventDefault();
      if (!e.clipboardData || this.hooks.paste?.(e.clipboardData)) return;
      this.paste(e.clipboardData.getData("text/plain").replace(/\r\n?/g, "\n"));
    });
    on("drop", (e) => e.preventDefault());
    root.addEventListener("focusin", () => this.enter(), { signal: this.stop.signal });
    root.addEventListener("focusout", (e) => this.leave(e), { signal: this.stop.signal });
    document.addEventListener("selectionchange", () => this.follow(), { signal: this.stop.signal });
    this.sizes.observe(root);
    void document.fonts?.ready.then(() => this.paint());
  }

  destroy() {
    this.stop.abort();
    this.sizes.disconnect();
  }

  /* ------------------------------------------------- what an editor says */

  /** Every row of the text as it is now, top to bottom. */
  protected abstract rows(): Row[];
  /** The first place at or after `at` a caret may stand: past a marker it does not go into. */
  protected hold(at: number): number { return at; }
  /** Where the words of the line `at` is on start: past its marker. */
  protected words(at: number): number { return lineStart(this.text, at); }
  /** How much of a row's start is not in the page even while it is drawn as typed. */
  protected unseen(row: Drawn): number;
  protected unseen() { return 0; }
  /** What typing `text` does, where it is more than putting it in. */
  protected typing(text: string): Edit | null;
  protected typing() { return null; }
  /** What Backspace does, where it is more than taking a character out. */
  protected erasing(): Edit | null { return null; }
  /** What Delete at the end of a line does, where it is more than bringing the next one up. */
  protected joining(): Edit | null { return null; }
  protected newline(shift: boolean): Edit | null;
  protected newline() { return this.put("\n"); }
  /** What Tab does; null lets it go to the next control. */
  protected tab(by: 1 | -1): Edit | null;
  protected tab() { return null; }
  /** Where Home goes from the start of a line's words. */
  protected home(at: number): number { return at; }
  /** What a copy takes. */
  protected taken(): { from: number; to: number; text: string } | null {
    return this.from === this.to ? null : { from: this.from, to: this.to, text: this.text.slice(this.from, this.to) };
  }
  protected cut({ from, to }: { from: number; to: number }): Edit { return { from, to, text: "", select: [from, from] }; }
  protected paste(text: string) { this.edit(this.put(text)); }
  /** Where in a row drawn whole a point is. */
  protected inside(row: Drawn, x: number, y: number): number;
  protected inside(row: Drawn) { return row.to; }
  /** Where a press under the last row goes. */
  protected below() { this.select(this.text.length); }
  /** Where the caret is when the focus first arrives. */
  protected entry(): number { return this.text.length; }

  /* ------------------------------------------------------ text, selection */

  get from() { return Math.min(this.sel.anchor, this.sel.head); }
  get to() { return Math.max(this.sel.anchor, this.sel.head); }
  get collapsed() { return this.sel.anchor === this.sel.head; }
  /** whether a caret has ever been put in it */
  get visited() { return this.entered; }

  /** `text` in place of the selection, with the caret after it. Typed over whole lines, it does not take the next one in. */
  put(text: string): Edit {
    const { from, to } = this;
    const at = from + text.length;
    const line = text !== "" && !text.endsWith("\n") && from < to && to < this.text.length && (from === lineStart(this.text, from) || from === this.words(from)) && this.text[to - 1] === "\n";
    return { from, to: line ? to - 1 : to, text, select: [at, at] };
  }

  /** The text is another one now: a draft read back, a language changed. `keep` makes it a step to undo. */
  load(text: string, keep = false) {
    if (keep) this.write({ from: 0, to: this.text.length, text, select: [text.length, text.length] }, "step");
    else {
      this.history.clear();
      this.text = text;
      this.sel = { anchor: 0, head: 0 };
      this.entered = this.focused;
    }
    this.goal = null;
    this.draw();
  }

  /** Leaves what there is to undo for the next editor of this name; `value` is the text as the host has it. */
  keep(name: string, value: string) {
    this.history.pause();
    keepUndo(name, { value, text: this.text, history: this.history });
  }

  /** Loads the text, with what the last editor of this name left to undo in it. */
  resume(name: string, value: string) {
    const was = takeUndo(name, value);
    this.load(was?.text ?? value);
    if (was) this.history = was.history;
  }

  /** Makes a change, as one step to undo unless it carries on a run of letters. */
  edit(e: Edit | null, how: How = "step") {
    if (!e) return;
    if (this.locked) return this.say(this.locked);
    const changes = this.text.slice(e.from, e.to) !== e.text;
    if (changes) this.write(e, how);
    else this.sel = { anchor: e.select[0], head: e.select[1] };
    this.settle();
    if (changes) this.hooks.changed(this.text, how);
    else if (e.why) this.say(e.why);
  }

  /** Shows that a key was heard and does nothing here: the caret, lit, thickens and springs back. */
  say(why: string) {
    this.paint();
    // begun again by its other name, as the blink is
    this.caret.dataset.nudge = this.caret.dataset.nudge === "a" ? "b" : "a";
    this.hooks.blocked?.(why);
  }

  private write(e: Edit, how: How) {
    const { from, to } = e;
    const before = this.sel;
    const removed = this.text.slice(from, to);
    this.text = applied(this.text, e);
    this.sel = { anchor: e.select[0], head: e.select[1] };
    this.history.add({ from, removed, added: e.text, before, after: this.sel }, how);
  }

  select(anchor: number, head = anchor, side: 1 | -1 = 1) {
    this.sel = { anchor, head };
    this.history.pause();
    this.settle(side);
  }

  undo(again = false) {
    const was = this.locked ? null : this.history.back(this.text, again);
    if (!was) return;
    this.text = was.text;
    this.sel = was.sel;
    this.settle();
    this.hooks.changed(this.text, "undo");
  }

  /** Keeps it from being written in, saying why, or lets it be. It still takes a caret, a search and a copy. */
  lock(why: string) {
    this.locked = why;
    this.paint();
  }

  focus() {
    this.root.focus({ preventScroll: true });
    // focus() on a box that already has the focus does not fire focusin
    if (!this.focused && document.activeElement === this.root) this.enter();
    else this.mark();
  }

  /** The selection is somewhere new: kept where a caret may stand, drawn, and brought into view. */
  private settle(side: 1 | -1 = 1, goal: number | null = null) {
    // a caret is kept out of a marker; whole lines selected begin and end where they do, marker and all
    const range = !this.collapsed;
    const fit = (to: number) => {
      const at = Math.max(0, Math.min(to, this.text.length));
      return range && at === lineStart(this.text, at) ? at : Math.min(this.text.length, this.hold(at));
    };
    this.sel = { anchor: fit(this.sel.anchor), head: fit(this.sel.head) };
    this.side = side;
    this.goal = goal;
    this.entered = true;
    this.draw();
    if (this.focused && !this.held) this.reveal();
  }

  /** Brings the caret into view. */
  reveal() {
    this.caret.scrollIntoView({ block: "nearest", inline: "nearest" });
  }

  /* -------------------------------------------------------------- drawing */

  draw() {
    if (this.composing) return;
    if (!this.held) this.shown = this.focused ? this.sel : null;
    const next = this.rows();
    const old = this.drawnRows;
    const sound = (d: Drawn) => d.el.parentNode === this.root && !this.spoilt.has(d.el);
    const same = (a: Drawn | undefined, b: Row | undefined) => !!a && !!b && a.sig === b.sig && sound(a);

    let head = 0;
    while (same(old[head], next[head])) head++;
    let tail = 0;
    while (tail < Math.min(old.length, next.length) - head && same(old[old.length - 1 - tail], next[next.length - 1 - tail])) tail++;

    // between the two, a row that only moved, or stayed among others that changed, is used again
    const spare = new Map<unknown, Drawn[]>();
    for (const d of old.slice(head, old.length - tail)) if (sound(d)) spare.set(d.sig, [...(spare.get(d.sig) ?? []), d]);
    const els = next.map((row, i) =>
      i < head ? old[i].el
        : i >= next.length - tail ? old[old.length - next.length + i].el
          : (spare.get(row.sig)?.shift()?.el ?? row.make()));

    const kept = new Set<Node>(els);
    for (const n of Array.from(this.root.childNodes)) if (!kept.has(n)) n.remove();
    let at: ChildNode | null = this.root.firstChild;
    for (const el of els) {
      if (el === at) at = at.nextSibling;
      else this.root.insertBefore(el, at);
    }

    let from = 0;
    this.drawnRows = next.map((row, i) => {
      const drawn = { ...row, el: els[i], from, to: from + (row.text?.length ?? 0) };
      if (row.text !== null) from = drawn.to + 1;
      return drawn;
    });
    this.spoilt.clear();
    this.root.toggleAttribute("data-empty", this.text === "");
    this.mark();
    this.hooks.drawn?.();
    this.paint();
  }

  protected rowAt(at: number): Drawn {
    let lo = 0;
    let hi = this.drawnRows.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (this.drawnRows[mid].from <= at) lo = mid;
      else hi = mid - 1;
    }
    // what is not text has the next row's place
    while (lo > 0 && this.drawnRows[lo].text === null) lo--;
    return this.drawnRows[lo];
  }

  private point(at: number): [Node, number] {
    const row = this.rowAt(at);
    return row.whole ? [this.root, this.drawnRows.indexOf(row)] : pointIn(row.el, at - row.from);
  }

  /** Puts the page's selection where this one is, for the highlight, the input method and the screen reader. */
  private mark() {
    if (document.activeElement !== this.root) return;
    const s = window.getSelection();
    if (!s) return;
    const [a, i] = this.point(this.sel.anchor);
    const [b, j] = this.point(this.sel.head);
    if (s.anchorNode !== a || s.anchorOffset !== i || s.focusNode !== b || s.focusOffset !== j) s.setBaseAndExtent(a, i, b, j);
  }

  /** Where the caret is on screen. */
  caretBox(): Box {
    const row = this.rowAt(this.sel.head);
    return caretIn(row.el, this.sel.head - row.from, this.side);
  }

  /** Draws the caret, whole and lit, wherever it has got to. */
  paint() {
    if (!this.drawnRows.length || !this.caret.parentElement) return;
    const here = document.activeElement;
    const on = this.focused && !!here && (here === this.root || this.root.contains(here)) && document.hasFocus() && !this.locked && (this.collapsed || this.composing);
    this.caret.toggleAttribute("data-on", on);
    const s = this.composing ? window.getSelection() : null;
    let box = this.caretBox();
    if (s?.focusNode && this.root.contains(s.focusNode) && s.focusNode.nodeType === Node.TEXT_NODE) box = caretIn(s.focusNode.parentElement!, charsBefore(s.focusNode.parentElement!, s.focusNode, s.focusOffset), -1);
    const within = this.caret.parentElement.getBoundingClientRect();
    this.caret.style.left = `${box.left - within.left}px`;
    this.caret.style.top = `${box.top - within.top}px`;
    this.caret.style.height = `${box.bottom - box.top}px`;
    // the blink begins again from lit: two names for one animation, and the other one starts it over
    this.caret.dataset.beat = this.caret.dataset.beat === "a" ? "b" : "a";
  }

  /* ---------------------------------------------------------------- focus */

  private enter() {
    // the browser may still put its own selection in what it has just given the focus to
    this.arriving = true;
    setTimeout(() => {
      this.arriving = false;
      this.mark();
    });
    if (this.focused) return this.draw();
    this.focused = true;
    if (!this.entered) {
      const at = this.hold(this.entry());
      this.sel = { anchor: at, head: at };
      this.entered = true;
    }
    this.draw();
  }

  private leave(e: FocusEvent) {
    // the window lost it, not the text; or it went to a control among the rows
    if (document.activeElement === this.root && !e.relatedTarget) return this.paint();
    if (e.relatedTarget instanceof Node && this.root.contains(e.relatedTarget)) return;
    this.focused = false;
    this.composing = false;
    this.history.pause();
    this.draw();
  }

  /** Whether an event is the text's, and not of a control standing among the rows. */
  private own(e: Event) {
    const t = e.target as Node;
    return t === this.root || !this.drawnRows.some((d) => d.text === null && d.el.contains(t));
  }

  /** The page's selection was moved by something else: a screen reader, a phone's handles, the system's own keys. */
  private follow() {
    const here = document.activeElement;
    if (this.held || this.composing || !here || (here !== this.root && !this.root.contains(here))) return;
    if (this.arriving) {
      this.arriving = false;
      return this.mark();
    }
    const s = window.getSelection();
    if (!s?.anchorNode || !s.focusNode || !this.root.contains(s.anchorNode) || !this.root.contains(s.focusNode)) return;
    const [a, i] = this.point(this.sel.anchor);
    const [b, j] = this.point(this.sel.head);
    if (s.anchorNode === a && s.anchorOffset === i && s.focusNode === b && s.focusOffset === j) return;
    const anchor = this.offsetOf(s.anchorNode, s.anchorOffset);
    const head = this.offsetOf(s.focusNode, s.focusOffset);
    // Safari names the same place another way
    if (anchor !== this.sel.anchor || head !== this.sel.head) this.select(anchor, head);
  }

  private offsetOf(node: Node, offset: number): number {
    if (node === this.root) return this.drawnRows.slice(offset).find((d) => d.text !== null)?.from ?? this.text.length;
    const row = this.drawnRows.find((d) => d.el.contains(node));
    if (!row) return this.sel.head;
    return row.whole || row.text === null ? row.from : Math.min(row.to, row.from + charsBefore(row.el, node, offset));
  }

  /* -------------------------------------------------------------- pointer */

  /** What is under a point of the window: the nearest edge of the nearest character, on the nearest line. */
  protected hit(x: number, y: number): { at: number; side: 1 | -1 } {
    const rows = this.drawnRows.filter((d) => d.text !== null);
    let lo = 0;
    let hi = rows.length - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (rows[mid].el.getBoundingClientRect().bottom > y) hi = mid;
      else lo = mid + 1;
    }
    // in the space over a row, the one above may be the nearer
    const over = rows[lo - 1];
    const row = over && y - over.el.getBoundingClientRect().bottom < rows[lo].el.getBoundingClientRect().top - y ? over : rows[lo];
    return this.inRow(row, x, y);
  }

  private inRow(row: Drawn, x: number, y: number): { at: number; side: 1 | -1 } {
    if (row.whole) return { at: this.inside(row, x, y), side: 1 };
    const lines = linesIn(row.el);
    const line = nearestLine(lines, y);
    // past the end of a row is after everything in it, marks not shown included
    if (!line || (x >= line.right && line === lines.at(-1))) return { at: row.to, side: 1 };
    const { at, side } = nearestIn(line, x);
    return { at: this.hold(row.from + at), side };
  }

  private press(e: MouseEvent) {
    if (e.button !== 0 || (e.ctrlKey && mac())) return;
    e.preventDefault();
    const { clientX: x, clientY: y } = e;
    // found before the focus opens the caret's line and moves the words
    const last = this.drawnRows.findLast((d) => d.text !== null);
    const under = !!last && last.el.getBoundingClientRect().height > 0 && y > last.el.getBoundingClientRect().bottom;
    const first = this.hit(x, y);
    this.held = true;
    this.entered = true;
    // the caret is there before the focus is: as it gives the focus, Safari scrolls to wherever
    // the selection is, whatever it is told
    this.sel = { anchor: e.shiftKey ? this.sel.anchor : first.at, head: first.at };
    this.focus();
    if (under && !e.shiftKey && e.detail < 2) {
      this.held = false;
      return this.below();
    }

    const span = (at: number): [number, number] =>
      e.detail === 2 ? wordAt(this.text, at)
        : e.detail > 2 ? [this.hold(lineStart(this.text, at)), Math.min(this.text.length, lineEnd(this.text, at) + 1)] : [at, at];
    const [a, b] = e.shiftKey ? [this.sel.anchor, this.sel.anchor] : span(first.at);
    let to = { x, y };
    const reach = (p: { at: number; side: 1 | -1 }) => {
      const [c, d] = span(p.at);
      if (c < a) this.select(b, c, p.side);
      else this.select(a, Math.max(b, d), p.side);
    };
    reach(first);

    // past the edge of what scrolls, the text comes to the pointer; the window's own foot may be
    // the screen's, which no pointer gets past, so there it is enough to come near
    const scroller = scrollerOf(this.root);
    let frame = 0;
    let dragged = false;
    const pull = () => {
      const { left, top, right, bottom } = scroller?.getBoundingClientRect() ?? { left: 0, top: 0, right: window.innerWidth, bottom: Infinity };
      const box = { left, top, right, bottom: Math.min(bottom, window.innerHeight - (dragged ? FOOT : 0)) };
      const by = (v: number, lo: number, hi: number) => (v < lo ? v - lo : v > hi ? v - hi : 0) / 3;
      const [dx, dy] = [by(to.x, box.left, box.right), by(to.y, box.top, box.bottom)];
      if (dx || dy) {
        (scroller ?? window).scrollBy(dx, dy);
        reach(this.hit(to.x, to.y));
      }
      frame = requestAnimationFrame(pull);
    };
    frame = requestAnimationFrame(pull);
    const done = new AbortController();
    const release = () => {
      cancelAnimationFrame(frame);
      done.abort();
      this.held = false;
      this.draw();
    };
    window.addEventListener("mousemove", (m) => {
      if (m.buttons === 0) return release();
      if (m.clientX === to.x && m.clientY === to.y) return;
      to = { x: m.clientX, y: m.clientY };
      dragged = true;
      reach(this.hit(to.x, to.y));
    }, { signal: done.signal });
    window.addEventListener("mouseup", release, { signal: done.signal });
    this.stop.signal.addEventListener("abort", release, { signal: done.signal });
  }

  /* ----------------------------------------------------------------- keys */

  /** A key that belongs to an input method choosing its letters. */
  busy = (e: Key) => this.composing || !!e.isComposing || e.keyCode === 229;

  /** Does what a key means here, and says whether it meant anything. */
  key(e: Key): boolean {
    if (this.busy(e)) return false;
    const apple = mac();
    const cmd = e.metaKey || (e.ctrlKey && !apple);
    const letter = e.key.toLowerCase();
    const unit = apple && e.metaKey ? "line" : (apple ? e.altKey : e.ctrlKey) ? "word" : "char";
    const plain = !e.metaKey && !e.ctrlKey && !e.altKey;
    const go = (at: number, side: 1 | -1 = 1) => this.select(e.shiftKey ? this.sel.anchor : at, at, side);

    switch (e.key) {
      case "ArrowLeft":
      case "ArrowRight": {
        if (e.ctrlKey && apple) return false;
        const by = e.key === "ArrowRight" ? 1 : -1;
        if (unit === "line") this.toEdge(by, e.shiftKey);
        else if (unit === "word") go(this.allow(wordStep(this.text, this.sel.head, by), by));
        else if (!this.collapsed && !e.shiftKey) go(by > 0 ? this.to : this.from);
        else go(this.beside(by));
        break;
      }
      case "ArrowUp":
      case "ArrowDown": {
        if (e.ctrlKey && apple) return false;
        const by = e.key === "ArrowDown" ? 1 : -1;
        if (unit === "line") go(by > 0 ? this.text.length : 0);
        else this.vertical(by, e.shiftKey);
        break;
      }
      case "Home":
      case "End": {
        const by = e.key === "End" ? 1 : -1;
        if (unit === "word") go(by > 0 ? this.text.length : 0);
        else this.toEdge(by, e.shiftKey);
        break;
      }
      case "PageUp":
      case "PageDown": {
        const box = scrollerOf(this.root)?.clientHeight || window.innerHeight;
        const by = e.key === "PageDown" ? 1 : -1;
        // measured down the text, which may scroll on the way
        const down = () => this.caretBox().top - this.root.getBoundingClientRect().top;
        const from = down();
        let was: number;
        do {
          was = this.sel.head;
          this.vertical(by, e.shiftKey);
        } while (this.sel.head !== was && Math.abs(down() - from) < box * 0.9);
        break;
      }
      case "Enter":
        if (!plain) return false;
        this.edit(this.newline(e.shiftKey));
        break;
      case "Backspace":
      case "Delete":
        if (e.ctrlKey && apple) return false;
        this.erase(e.key === "Delete" ? 1 : -1, unit);
        break;
      case "Tab": {
        const edit = plain ? this.tab(e.shiftKey ? -1 : 1) : null;
        if (!edit || this.locked) return false;
        this.edit(edit);
        break;
      }
      default:
        if (!cmd || e.altKey || !["a", "z", "y"].includes(letter) || (letter === "a" && e.shiftKey)) return false;
        if (letter === "a") this.select(0, this.text.length);
        else this.undo(letter === "y" || e.shiftKey);
    }
    e.preventDefault();
    return true;
  }

  /** A place nearer `by` that a caret may stand: before a marker it does not go into is the line above. */
  private allow(at: number, by: 1 | -1) {
    const to = this.hold(at);
    return to === at || by > 0 ? to : to <= this.sel.head - 1 ? to : Math.max(0, lineStart(this.text, at) - 1);
  }

  private beside = (by: 1 | -1) => this.allow(step(this.text, this.sel.head, by), by);

  private toEdge(by: 1 | -1, extend: boolean) {
    const row = this.rowAt(this.sel.head);
    const box = this.caretBox();
    const line = nearestLine(linesIn(row.el), (box.top + box.bottom) / 2);
    const edge = line ? nearestIn(line, by * 1e7) : { at: by > 0 ? row.to - row.from : 0, side: 1 as const };
    const held = this.hold(row.from + edge.at);
    const at = by < 0 ? this.home(held) : held;
    this.select(extend ? this.sel.anchor : at, at, edge.side);
  }

  /** One line up or down, keeping to the column it set out from. */
  private vertical(by: 1 | -1, extend: boolean) {
    const rows = this.drawnRows;
    const here = this.rowAt(this.sel.head);
    const box = this.caretBox();
    const lines = linesIn(here.el);
    const go = (at: number, side: 1 | -1, goal: number | null) => {
      this.sel = { anchor: extend ? this.sel.anchor : at, head: at };
      this.history.pause();
      this.settle(side, goal);
    };

    const on = nearestLine(lines, (box.top + box.bottom) / 2);
    const wrapped = on && lines[lines.indexOf(on) + by];
    const laid = here.el.getBoundingClientRect().height > 0;
    const goal = this.goal ?? (laid ? box.left : this.sel.head - here.from);
    if (wrapped) {
      const { at, side } = nearestIn(wrapped, goal);
      return go(this.hold(here.from + at), side, goal);
    }

    let i = rows.indexOf(here) + by;
    while (rows[i]?.text === null) i += by;
    const row = rows[i];
    if (!row) return go(by > 0 ? this.text.length : 0, 1, null);
    if (row.whole) return go(by > 0 ? row.from : row.to, 1, goal);
    if (!laid) return go(Math.min(row.to, this.hold(row.from + goal)), 1, goal);
    const r = row.el.getBoundingClientRect();
    const { at, side } = this.inRow(row, goal, by > 0 ? r.top : r.bottom);
    go(at, side, goal);
  }

  private erase(by: 1 | -1, unit: "char" | "word" | "line") {
    if (!this.collapsed) return this.edit(this.put(""));
    const at = this.sel.head;
    const words = this.words(at);
    // a marker goes as one thing, whatever the key takes elsewhere
    const own = by > 0 ? (at === lineEnd(this.text, at) ? this.joining() : null)
      : unit === "char" || at === words ? this.erasing() : null;
    if (own) return this.edit(own);
    let to = unit === "word" ? wordStep(this.text, at, by) : unit === "line" ? (by > 0 ? lineEnd(this.text, at) : lineStart(this.text, at)) : at;
    // a word is on its line: past the end of that is a key of its own
    if (by < 0 && at > words) to = Math.max(to, words);
    if (by > 0 && at < lineEnd(this.text, at)) to = Math.min(to, lineEnd(this.text, at));
    if (to === at) to = this.beside(by);
    if (to !== at) this.edit({ from: Math.min(at, to), to: Math.max(at, to), text: "", select: [Math.min(at, to), Math.min(at, to)] }, "erase");
  }

  /* ---------------------------------------------------------------- input */

  insert(text: string) {
    this.edit((this.collapsed && this.typing(text)) || this.put(text), "type");
  }

  /**
   * A character is taken at its key, not at the `beforeinput` after it. Typed
   * on a page too short to scroll and refused only there, it leaves Safari
   * scrolling whatever the page shows next slowly, until the window is resized.
   */
  private typed(e: KeyboardEvent) {
    if (this.composing || e.isComposing || e.ctrlKey || e.metaKey || [...e.key].length !== 1) return;
    e.preventDefault();
    this.insert(e.key);
  }

  /** What the browser is about to do: done here instead, except while letters are being composed. */
  private before(e: InputEvent) {
    if (this.composing || e.inputType === "insertCompositionText") return;
    e.preventDefault();
    const t = e.inputType;
    // a correction names the word it is for, which is not the selection
    const range = t === "insertText" || t === "insertReplacementText" ? e.getTargetRanges?.()[0] : undefined;
    if (range && !range.collapsed) {
      const [a, b] = [this.offsetOf(range.startContainer, range.startOffset), this.offsetOf(range.endContainer, range.endOffset)];
      if (a !== this.from || b !== this.to) {
        const text = e.data ?? e.dataTransfer?.getData("text/plain") ?? "";
        return this.edit({ from: a, to: b, text, select: [a + text.length, a + text.length] });
      }
    }
    if (t === "insertText" || t === "insertReplacementText") this.insert((e.data ?? e.dataTransfer?.getData("text/plain") ?? "").replace(/\r\n?/g, "\n"));
    else if (t === "insertParagraph" || t === "insertLineBreak") this.edit(this.newline(t === "insertLineBreak"));
    else if (t === "historyUndo" || t === "historyRedo") this.undo(t === "historyRedo");
    else if (t.startsWith("delete")) {
      const unit = /Word/.test(t) ? "word" : /Line|Paragraph/.test(t) ? "line" : "char";
      this.erase(/Forward|EndOfParagraph/.test(t) ? 1 : -1, unit);
    }
  }

  /**
   * The browser has written in the page after all: a composed word, or a
   * phone's keyboard that asks nobody. The page is read back, what changed is
   * made a change like any other, and everything is drawn again.
   */
  private readBack() {
    const s = window.getSelection();
    const known = new Map<Node, Drawn>(this.drawnRows.map((d) => [d.el, d]));
    const lines: string[] = [];
    let head: number | null = null;
    let at = 0;
    this.root.childNodes.forEach((n) => {
      const row = known.get(n);
      if (row?.text === null) return;
      const whole = !!row?.whole;
      const before = !whole && s?.focusNode && n.contains(s.focusNode) ? charsBefore(n, s.focusNode, s.focusOffset) : null;
      // the caret's own row shows every character but an indent, which its first piece stands for
      const lead = row ? this.unseen(row) : 0;
      const drawn = (row?.text?.slice(0, lead) ?? "") + (n.textContent ?? "");
      // a browser writes some spaces as ones that do not break; those that were there stay
      const line = row && (whole || !this.opened(row) || drawn === row.text) ? row.text! : drawn.replaceAll("\u00a0", " ");
      if (before !== null) head = at + Math.min(before, line.length);
      if (before !== null || (row && line !== row.text)) this.spoilt.add(n);
      lines.push(line);
      at += line.length + 1;
    });
    const now = lines.join("\n");
    if (now === this.text) return this.draw();
    const change = difference(this.text, now);
    const to = head ?? change.from + change.text.length;
    if (this.locked) this.draw();
    this.edit({ ...change, select: [to, to] }, "type");
  }

  /** Whether a row is drawn as it is typed, so that what is in it is its text. */
  protected opened(row: Drawn): boolean;
  protected opened() { return true; }

  private clip(e: ClipboardEvent, cut: boolean) {
    const what = this.taken();
    if (!what) return;
    e.preventDefault();
    e.clipboardData?.setData("text/plain", what.text);
    if (cut) this.edit(this.cut(what));
  }
}

/** How near the window's foot a drag has to come for the text to move, in px. */
const FOOT = 24;

/** The nearest box round an element that scrolls, or null where the page does. */
function scrollerOf(el: HTMLElement): HTMLElement | null {
  for (let n = el.parentElement; n && n !== document.body; n = n.parentElement)
    if ((n.scrollHeight > n.clientHeight || n.scrollWidth > n.clientWidth) && /(auto|scroll)/.test(getComputedStyle(n).overflow)) return n;
  return null;
}
