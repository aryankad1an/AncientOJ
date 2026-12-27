"use client";

import {
  Fragment,
  memo,
  useLayoutEffect,
  useRef,
  useState,
  type ClipboardEvent,
  type DragEvent,
  type FocusEvent,
  type KeyboardEvent,
  type MouseEvent,
} from "react";
import { PictureSize } from "./PictureSize";
import { useReadOnly } from "./ReadOnly";
import { tip } from "./Tip";
import { RichText } from "./RichText";
import { EditorToolbar } from "./EditorToolbar";
import { useFilePicker } from "./FilePicker";
import { useMentions } from "./MentionMenu";
import { parseMarkdown, pictureIn, resizePicture, type Size } from "@/lib/markdown";
import type { Resolve } from "@/lib/content";
import { applyTool, SHORTCUT, type Edit, type Tool } from "@/lib/mdedit";
import { breakAt, enterAt, joinBlocks, kindOf, segment, sourceOffset, type Kind } from "@/lib/mdblocks";
import { paintLive, placeLive, readLive, selectionOf, showMarks } from "@/lib/livemd";
import { copied, tabAt, untypeIndent } from "@/lib/mdlist";
import { inEmptyPair, typeDollar, untypeDollar, withoutPartner } from "@/lib/mdpairs";
import { useHistory } from "@/lib/history";

/** The tool that shows as pressed while the caret is in a block of this kind. */
const PRESSED: Partial<Record<Kind, Tool>> = {
  h2: "heading",
  h3: "heading",
  h4: "heading",
  quote: "quote",
  list: "bullets",
  olist: "numbers",
  code: "block",
  math: "mathblock",
};

/** A block the caret can simply carry on in; after anything else a new line starts. */
const CONTINUES = new Set<Kind>(["p", "list", "olist", "quote"]);

const LISTS = new Set<Kind>(["list", "olist"]);

/** Where the host keeps the pictures its text places. */
export type Pictures = {
  /** the file dialog's filter */
  accept: string;
  /** keeps them, and answers the Markdown that places each one kept, and why it stopped */
  add: (files: File[]) => Promise<{ refs: string[]; error?: string }>;
};

/** Where the selection should be once a newly opened block is drawn. */
type Want = { at: number; end?: number };

/** A moment to go back to: every block, the one being written, and where its caret was. */
type Snap = { blocks: string[]; active: number | null; at: number };

/**
 * Where "carry on at the end" lands: the last block if the caret can simply
 * continue in it, or a fresh block after it. Returns the list and the index.
 */
function endOf(blocks: string[]): [string[], number] {
  const last = blocks.length - 1;
  if (last >= 0 && (blocks[last] === "" || CONTINUES.has(kindOf(blocks[last])))) return [blocks, last];
  return [[...blocks, ""], blocks.length];
}

/**
 * A block as it reads. Drawn again only when its own source changes, so a
 * keystroke in one block does not parse and draw every other block again.
 */
const View = memo(function View({ src, resolve }: { src: string; resolve?: Resolve }) {
  return <RichText blocks={parseMarkdown(src, resolve)} />;
});

/**
 * Where offset `at` of `src` falls once `src` is split into `parts`: which
 * part, and how far into it. Each part is a run of `src`'s own lines, so it is
 * found in order; a point in the blank lines between two parts goes to the
 * end of the one before.
 */
function placeIn(src: string, parts: string[], at: number): [number, number] {
  let from = 0;
  for (let k = 0; k < parts.length; k++) {
    const start = src.indexOf(parts[k], from);
    const end = start + parts[k].length;
    if (at <= end) return [k, Math.max(0, at - start)];
    from = end;
    if (k + 1 < parts.length && at < src.indexOf(parts[k + 1], from)) return [k, parts[k].length];
  }
  const last = parts.length - 1;
  return [last, parts[last].length];
}

/** What Backspace does that the browser would not, or null. */
const backspace = (src: string, at: number) => untypeDollar(src, at) ?? untypeIndent(src, at);

/** An edit applied to a source, as the new source. */
const applied = (src: string, e: Edit) => src.slice(0, e.from) + e.text + src.slice(e.to);

/** The text node and offset under a point, in whichever form this browser offers. */
function caretAt(x: number, y: number): { node: Node; offset: number } | null {
  const doc = document as Document & {
    caretPositionFromPoint?: (x: number, y: number) => { offsetNode: Node; offset: number } | null;
  };
  const pos = doc.caretPositionFromPoint?.(x, y);
  if (pos) return { node: pos.offsetNode, offset: pos.offset };
  const range = document.caretRangeFromPoint?.(x, y);
  return range ? { node: range.startContainer, offset: range.startOffset } : null;
}

/**
 * Markdown, written the way Obsidian's live preview writes it. The block the
 * caret is in is its own source, styled as it reads: type `# ` and the `#`
 * dims and the line becomes a heading; take the space away and it is text
 * again. `**`, `` ` `` and the rest dim beside the words they mark, and hide
 * on the lines the caret is not on, where formulas are set. Every other block
 * is the page. The host keeps plain Markdown; undo steps back a word at a time.
 */
export function MarkdownEditor({
  value,
  onChange,
  label,
  placeholder,
  variant = "comment",
  autoFocus = false,
  onKeyDown,
  resolve,
  pictures,
}: {
  value: string;
  onChange: (v: string) => void;
  /** what the field is, for a screen reader: "Comment", "Entry body" */
  label: string;
  placeholder?: string;
  /** a comment is a short box; an entry is a page */
  variant?: "comment" | "entry";
  autoFocus?: boolean;
  /** the keys the host owns — send, cancel — after the editor has had its turn */
  onKeyDown?: (e: KeyboardEvent<HTMLElement>) => void;
  /** finds a picture named in the text, where pictures are kept beside it; keep it stable */
  resolve?: Resolve;
  /** lets a picture be chosen, dropped or pasted into the text */
  pictures?: Pictures;
}) {
  // asked to take focus on arrival, it arrives already open at the end
  const [start] = useState(() => (autoFocus ? endOf(segment(value)) : ([segment(value), null] as const)));
  const [blocks, setBlocks] = useState<string[]>(start[0]);
  const [seen, setSeen] = useState(value);
  const [active, setActive] = useState<number | null>(start[1]);
  /** bumped when the open block must be drawn again from its source by the effect — opening it, undo, redo */
  const [paints, setPaints] = useState(0);
  /** where the caret is between two dollars with nothing in them yet; the second is not the writer's until something is */
  const [pair, setPair] = useState<number | null>(null);
  const [adding, setAdding] = useState(false);
  const [refused, setRefused] = useState("");
  const [hot, setHot] = useState(false);
  const locked = useReadOnly();
  const live = useRef<HTMLDivElement | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const want = useRef<Want | null>(start[1] === null ? null : { at: start[0][start[1]].length });
  const history = useHistory<Snap>();

  // The host changed the text itself — a draft read back, a discard, a comment
  // sent. What this editor emitted comes back equal to its blocks and is kept.
  if (value !== seen) {
    setSeen(value);
    if (value !== joinBlocks(blocks)) {
      setBlocks(segment(value));
      setActive(null);
    }
  }

  const commit = (next: string[]) => {
    setBlocks(next);
    const v = joinBlocks(next);
    if (v !== value) onChange(v);
  };

  const caret = () => (live.current ? selectionOf(live.current)?.start : undefined) ?? 0;

  /** Keeps the moment before a change, so undo can come back to it. */
  const moment = (at = caret()): Snap => ({ blocks, active, at });
  /** the blocks last kept, so one moment is never kept twice */
  const kept = useRef<string[] | null>(null);
  /** whether the last change was typing or deleting; null once the caret has gone elsewhere */
  const doing = useRef<"typing" | "deleting" | null>(null);
  const remember = (at?: number) => {
    if (kept.current === blocks) return;
    history.keep(moment(at));
    kept.current = blocks;
  };

  const restore = (s: Snap) => {
    want.current = { at: s.at };
    kept.current = doing.current = null;
    commit(s.blocks);
    setActive(s.active);
    setPair(s.active !== null && inEmptyPair(s.blocks[s.active], s.at) ? s.at : null);
    setPaints((n) => n + 1);
  };

  const undo = () => {
    const s = history.undo(moment());
    if (s) restore(s);
  };

  const redo = () => {
    const s = history.redo(moment());
    if (s) restore(s);
  };

  /** The open block becomes `src`: kept, drawn again at once, and the selection put back at `start`..`end`. */
  const redraw = (src: string, start: number, end = start) => {
    const el = live.current;
    if (active === null || !el) return;
    remember();
    const next = [...blocks];
    next[active] = src;
    commit(next);
    draw(el, src, start, end);
  };

  /** Draws the open block, minding a pair of dollars the caret is in. */
  const draw = (el: HTMLElement, src: string, start: number, end: number) => {
    const between = start === end && inEmptyPair(src, start) ? start : null;
    setPair(between);
    paintLive(el, src, withoutPartner(src, between));
    placeLive(el, start, end);
  };

  // a handle chosen from the menu replaces what was typed of it
  const mentions = useMentions((from, to, text) => {
    if (active === null) return;
    const src = blocks[active];
    redraw(src.slice(0, from) + text + src.slice(to), from + text.length);
  });

  /**
   * Moves the caret into block `target` at `at`. The block being left is
   * settled first — split into the blocks it now holds, so a pasted page or a
   * typed blank line becomes what it is — and `target` is shifted to match.
   */
  const go = (list: string[], target: number, at: number, from: number | null = active, end = at) => {
    let next = list;
    let to = target;
    if (from !== null && from !== target && from < list.length) {
      const parts = segment(from === active ? withoutPartner(list[from], pair) : list[from]);
      next = [...list.slice(0, from), ...parts, ...list.slice(from + 1)];
      if (target > from) to = target + parts.length - 1;
    }
    want.current = { at, end };
    doing.current = null;
    mentions.close();
    commit(next);
    setActive(to);
    if (from !== target) setPair(null);
    setPaints((n) => n + 1);
  };

  /** The end of the text: the last block if the caret can carry on in it, else a fresh line after it. A tool is used there. */
  const openEnd = (tool?: Tool) => {
    const [list, i] = endOf(blocks);
    const src = list[i];
    if (!tool) return go(list, i, src.length);
    const edit = applyTool(tool, { value: src, start: src.length, end: src.length });
    const next = [...list];
    next[i] = applied(src, edit);
    remember();
    go(next, i, edit.select[0], active, edit.select[1]);
  };

  /**
   * Pictures, each a block of its own: where the caret is in a paragraph, after
   * any other block, or at the end of a text nobody is in. One is left open, to
   * be given its size; the caret goes on under several.
   */
  const place = (refs: string[]) => {
    remember();
    const on = refs.length === 1 ? { back: 1, at: refs[0].length } : { back: 0, at: 0 };
    if (active === null) {
      const next = [...blocks.filter((b) => b.trim() !== ""), ...refs, ""];
      return go(next, next.length - 1 - on.back, on.at, null);
    }
    const src = blocks[active];
    const spot = live.current && kindOf(src) === "p" ? selectionOf(live.current)?.start : undefined;
    const at = spot ?? src.length;
    const before = src.slice(0, at).trimEnd();
    const head = [...blocks.slice(0, active), ...(before ? [before] : []), ...refs];
    go([...head, src.slice(at).trimStart(), ...blocks.slice(active + 1)], head.length - on.back, on.at, null);
  };

  /** The open picture is given a size. The caret stays in the field it is typed in. */
  const resize = (size: Size) => {
    const el = live.current;
    if (active === null || !el) return;
    remember();
    const next = [...blocks];
    next[active] = resizePicture(blocks[active], size);
    commit(next);
    paintLive(el, next[active]);
  };

  const take = async (files: File[]) => {
    if (!pictures || adding || files.length === 0) return;
    setAdding(true);
    setRefused("");
    const { refs, error } = await pictures.add(files);
    setAdding(false);
    if (error) setRefused(error);
    // the text may have moved on while they went up
    if (refs.length) latest.current.place(refs);
  };

  const picker = useFilePicker({
    accept: pictures?.accept ?? "",
    multiple: true,
    onFiles: (files) => void take(files),
  });

  /** A file held over the text, which the browser would otherwise open in its place. */
  const carries = (e: DragEvent) => !!pictures && Array.from(e.dataTransfer.types).includes("Files");

  /** Enter, and Shift+Enter: a new block, the next item, or a line inside this one. */
  const enter = (shift: boolean) => {
    const el = live.current;
    if (active === null || !el) return;
    const i = active;
    const sel = selectionOf(el) ?? { start: blocks[i].length, end: blocks[i].length };
    const src = blocks[i].slice(0, sel.start) + blocks[i].slice(sel.end);
    const at = sel.start;
    const act = shift ? breakAt(src, at) : enterAt(src, at);
    if (act.k === "newline") return redraw(`${src.slice(0, at)}\n${src.slice(at)}`, at + 1);
    if (act.k === "edit") return redraw(applied(src, act.edit), act.edit.select[0]);
    remember();
    const next = [...blocks];
    next.splice(i, 1, act.before, act.after);
    go(next, i + 1, 0);
  };

  /**
   * The open block now holds several — a page pasted, or a blank line typed —
   * so it is split into them at once, with the caret in the one it is in, and
   * typing never has more than one block to draw. Leaving it would split it
   * the same way. False when it is still one block.
   */
  const settle = (src: string, at: number) => {
    if (active === null) return false;
    const parts = segment(src);
    if (parts.length < 2) return false;
    const [k, off] = placeIn(src, parts, at);
    go([...blocks.slice(0, active), ...parts, ...blocks.slice(active + 1)], active + k, off, null);
    return true;
  };

  /** The open block becomes `src`, split if it now holds several. False when it was. */
  const put = (src: string, start: number, end = start) => {
    const el = live.current;
    if (active === null || !el) return false;
    // two dollars just paired are not the display maths that would be a block of its own
    if (!inEmptyPair(src, start) && settle(src, start)) return false;
    const next = [...blocks];
    next[active] = src;
    commit(next);
    draw(el, src, start, end);
    return true;
  };

  /** `$` typed, or Backspace: what `edit` says it does. False when it is the browser's to do. */
  const type = (edit: typeof typeDollar) => {
    const at = live.current ? selectionOf(live.current)?.start : undefined;
    if (active === null || at === undefined) return false;
    const act = edit(blocks[active], at);
    if (!act) return false;
    // stepping over a dollar changes nothing to go back to
    if (act.text || act.from !== act.to) remember();
    put(applied(blocks[active], act), act.select[0]);
    return true;
  };

  // the latest state, for the native listeners and the focus check that runs a frame after a blur
  const latest = useRef<{
    blocks: string[];
    active: number | null;
    pair: number | null;
    commit: (next: string[]) => void;
    undo: () => void;
    redo: () => void;
    enter: (shift: boolean) => void;
    remember: () => void;
    place: (refs: string[]) => void;
    type: (edit: typeof typeDollar) => boolean;
  }>({
    blocks, active, pair, commit, undo, redo,
    enter: () => {}, remember: () => {}, place: () => {}, type: () => false,
  });

  useLayoutEffect(() => {
    latest.current = { blocks, active, pair, commit, undo, redo, enter, remember, place, type };
  });

  // A block just opened, or brought back by undo, is drawn from its source and
  // given the caret. Typing draws in its own handler, so this is not run per key.
  useLayoutEffect(() => {
    const el = live.current;
    const { blocks: now, active: a, pair: between } = latest.current;
    if (!el || a === null) return;
    paintLive(el, now[a] ?? "", withoutPartner(now[a] ?? "", between));
    const w = want.current;
    if (!w) return;
    want.current = null;
    el.focus();
    placeLive(el, w.at, w.end ?? w.at);
  }, [active, paints]);

  /** Focus has left the editor: the last block settles and everything reads as the page. */
  const blurred = (e: FocusEvent<HTMLDivElement>) => {
    if (root.current?.contains(e.relatedTarget as Node | null)) return;
    // a block swap removes the old one, which also reads as a blur; the frame
    // after it, the new one has the focus and nothing is left
    requestAnimationFrame(() => {
      if (root.current?.contains(document.activeElement)) return;
      mentions.close();
      const { blocks: now, active: a, pair: between, commit: keep } = latest.current;
      if (a === null) return;
      keep([...now.slice(0, a), ...segment(withoutPartner(now[a] ?? "", between)), ...now.slice(a + 1)]);
      setActive(null);
      setPair(null);
    });
  };

  const runTool = (tool: Tool) => {
    const el = live.current;
    const sel = el ? selectionOf(el) : null;
    if (active === null || !el || !sel) return openEnd(tool);
    const src = blocks[active];
    const edit = applyTool(tool, { value: src, start: sel.start, end: sel.end });
    redraw(applied(src, edit), edit.select[0], edit.select[1]);
  };

  /**
   * The browser's own editing is kept to typing and deleting. Its undo cannot
   * know a block that was drawn again, so undo is the editor's; its bold and
   * italic would write tags Markdown cannot say; and a phone's keyboard sends
   * Enter here, with no key event before it. The caret's lines are marked as
   * the selection moves, so their marks show.
   */
  const attach = (el: HTMLDivElement | null) => {
    live.current = el;
    if (!el) return;
    const onBefore = (e: InputEvent) => {
      const { undo: back, redo: again, enter: newline, remember: keep, type: edited } = latest.current;
      // what is about to go is kept first: a selection typed over or deleted
      // (all of it, after select all), or a word or a line taken at once
      const sel = window.getSelection();
      const ranged = sel !== null && sel.rangeCount > 0 && !sel.getRangeAt(0).collapsed;
      if (!e.inputType.startsWith("history") && (ranged || /^delete(Word|Soft|Hard|Entire)/.test(e.inputType))) keep();
      if (e.inputType === "historyUndo") back();
      else if (e.inputType === "historyRedo") again();
      else if (e.inputType === "insertParagraph") newline(false);
      else if (e.inputType === "insertLineBreak") newline(true);
      else if (e.inputType.startsWith("format")) {
        // nothing is done
      } else {
        const edit = e.inputType === "deleteContentBackward" ? backspace
          : e.inputType === "insertText" && e.data === "$" ? typeDollar : null;
        if (!edit || ranged || !edited(edit)) return;
      }
      e.preventDefault();
    };
    const onSelect = () => {
      const s = selectionOf(el);
      if (s) showMarks(el, s.start, s.end);
    };
    el.addEventListener("beforeinput", onBefore);
    document.addEventListener("selectionchange", onSelect);
    return () => {
      el.removeEventListener("beforeinput", onBefore);
      document.removeEventListener("selectionchange", onSelect);
    };
  };

  /** Any change the browser made: read the text back as source, keep it, and draw it again under the caret. */
  const typed = (el: HTMLDivElement, now: "typing" | "deleting", word = false) => {
    if (active === null) return;
    const src = readLive(el);
    const sel = selectionOf(el) ?? { start: src.length, end: src.length };
    // a word is one step of undo, and so is a run of letters deleted; the caret goes back to where it was before this one
    if (word || now !== doing.current) remember(sel.start - (src.length - blocks[active].length));
    doing.current = now;
    if (put(src, sel.start, sel.end)) mentions.look(src, sel.start);
  };

  /** A copy is the Markdown itself: what the browser would take leaves out what is hidden. */
  const copy = (e: ClipboardEvent<HTMLDivElement>) => {
    const sel = selectionOf(e.currentTarget);
    if (active === null || !sel || sel.start === sel.end) return;
    e.preventDefault();
    const src = blocks[active];
    const text = copied(src, sel.start, sel.end);
    e.clipboardData.setData("text/plain", text);
    const from = sel.end - text.length;
    if (e.type === "cut") redraw(src.slice(0, from) + src.slice(sel.end), from);
  };

  const pasted = (e: ClipboardEvent<HTMLDivElement>) => {
    e.preventDefault();
    const el = live.current;
    if (active === null || !el) return;
    const text = e.clipboardData.getData("text/plain").replace(/\r\n/g, "\n");
    // a screenshot, or a picture copied off a page; text copied with one is still text
    if (pictures && !text && e.clipboardData.files.length) return void take(Array.from(e.clipboardData.files));
    const src = blocks[active];
    const sel = selectionOf(el) ?? { start: src.length, end: src.length };
    const next = src.slice(0, sel.start) + text + src.slice(sel.end);
    const at = sel.start + text.length;
    remember();
    put(next, at);
  };

  const keys = (e: KeyboardEvent<HTMLDivElement>) => {
    if (active === null || e.nativeEvent.isComposing) return;
    // while a mention is offered, its menu has the arrows, Enter, Tab and Escape
    if (mentions.key(e)) return;
    const el = e.currentTarget;
    const i = active;
    const src = blocks[i];
    const sel = selectionOf(el) ?? { start: src.length, end: src.length };
    const collapsed = sel.start === sel.end;
    const cmd = (e.metaKey || e.ctrlKey) && !e.altKey;
    const plain = !e.metaKey && !e.ctrlKey && !e.altKey;
    const key = e.key.toLowerCase();

    if (cmd && (key === "z" || key === "y")) {
      e.preventDefault();
      if (key === "y" || e.shiftKey) redo();
      else undo();
      return;
    }

    // Select all is the whole text, not the one block the caret is in: every
    // block opens as one, all of it selected, so it can be typed over, deleted
    // or copied whole. Leaving it settles it back into blocks, as a paste does.
    if (cmd && key === "a" && !e.shiftKey) {
      e.preventDefault();
      const whole = joinBlocks(blocks);
      go([whole], 0, 0, null, whole.length);
      return;
    }

    const tool = cmd && !e.shiftKey ? SHORTCUT[key] : undefined;
    if (tool) {
      e.preventDefault();
      runTool(tool);
      return;
    }

    if (e.key === "Enter" && plain) {
      e.preventDefault();
      enter(e.shiftKey);
      return;
    }

    // Tab moves a list's item a level and indents anything else; Escape lets the next one leave
    if (e.key === "Tab" && plain) {
      const by = e.shiftKey ? -1 : 1;
      const edit = tabAt(src, sel.start, sel.end, by);
      if (!edit) return;
      e.preventDefault();
      const next = applied(src, edit);
      if (next !== src) return redraw(next, edit.select[0], edit.select[1]);
      // the first item of a list with another list over it goes in under that one's last
      if (by < 0 || i === 0 || !LISTS.has(kindOf(src)) || !LISTS.has(kindOf(blocks[i - 1]))) return;
      const above = `${blocks[i - 1]}\n`;
      const under = tabAt(above + src, above.length + sel.start, above.length + sel.end, by);
      const joined = under && applied(above + src, under);
      if (!joined || joined === above + src) return;
      remember();
      go([...blocks.slice(0, i - 1), joined, ...blocks.slice(i + 1)], i - 1, under.select[0], null, under.select[1]);
      return;
    }

    // at the very start, Backspace reaches back into the block above
    if (e.key === "Backspace" && plain && collapsed && sel.start === 0 && i > 0) {
      e.preventDefault();
      const prev = blocks[i - 1];
      const pk = kindOf(prev);
      const kind = kindOf(src);
      remember();
      if (src === "") {
        const next = [...blocks];
        next.splice(i, 1);
        go(next, i - 1, prev.length, null);
      } else if (pk === "code" || pk === "math" || pk === "table" || kind === "code" || kind === "math") {
        go(blocks, i - 1, prev.length);
      } else {
        const next = [...blocks];
        next.splice(i - 1, 2, pk.startsWith("h") ? prev + src : `${prev}\n${src}`);
        go(next, i - 1, prev.length, null);
      }
      return;
    }

    if (e.key === "Delete" && plain && collapsed && sel.start === src.length && i < blocks.length - 1) {
      const nb = blocks[i + 1];
      if (kindOf(nb) === "p" && kindOf(src) === "p") {
        e.preventDefault();
        remember();
        const next = [...blocks];
        next.splice(i, 2, `${src}\n${nb}`);
        go(next, i, src.length, null);
        return;
      }
    }

    // across a block's edge, the caret walks on into the next one
    if (plain && !e.shiftKey && collapsed) {
      const back = (e.key === "ArrowUp" || e.key === "ArrowLeft") && sel.start === 0;
      const on = (e.key === "ArrowDown" || e.key === "ArrowRight") && sel.start === src.length;
      if (back && i > 0) {
        e.preventDefault();
        go(blocks, i - 1, blocks[i - 1].length);
        return;
      }
      if (on && i < blocks.length - 1) {
        e.preventDefault();
        go(blocks, i + 1, 0);
        return;
      }
    }

    onKeyDown?.(e);
    if (e.key === "Escape" && !e.defaultPrevented) el.blur();
  };

  /** A click on rendered text opens that block with the caret under the letter clicked. */
  const pick = (i: number) => (e: MouseEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    e.preventDefault();
    const box = e.currentTarget;
    const hit = caretAt(e.clientX, e.clientY);
    let at = blocks[i].length;
    if (hit && box.contains(hit.node)) {
      const range = document.createRange();
      range.setStart(box, 0);
      range.setEnd(hit.node, hit.offset);
      at = sourceOffset(blocks[i], range.toString().length);
    }
    go(blocks, i, at);
  };

  const here = active !== null ? kindOf(withoutPartner(blocks[active] ?? "", pair)) : null;
  const pressed = here ? PRESSED[here] : undefined;
  const picture = active !== null && resolve ? pictureIn(blocks[active] ?? "") : null;
  const file = picture && resolve?.(picture.name);
  const empty = blocks.every((b) => b.trim() === "");

  // the page it makes, in the editor's own box, with nowhere for a caret to go
  if (locked)
    return (
      <div className="mde" data-variant={variant}>
        <EditorToolbar label={label} onTool={() => {}} onPicture={pictures && (() => {})} />
        <div className="mde__doc" role="group" aria-label={label} data-locked {...tip(locked)}>
          {empty ? <p className="mde__ph">Nothing is written here.</p> : blocks.map((src, i) => src.trim() !== "" && (
            <div key={i} className="mde__blk" data-kind={kindOf(src)}><View src={src} resolve={resolve} /></div>
          ))}
        </div>
      </div>
    );

  return (
    <div className="mde" data-variant={variant} ref={root} onBlur={blurred}>
      <EditorToolbar
        label={label}
        pressed={pressed}
        onTool={runTool}
        onPicture={pictures && picker.open}
        adding={adding}
      />
      {pictures && picker.input}

      <div
        className="mde__doc"
        role="group"
        aria-label={label}
        data-hot={hot || undefined}
        onDragOver={(e) => {
          if (!carries(e)) return;
          e.preventDefault();
          setHot(true);
        }}
        onDragLeave={() => setHot(false)}
        onDropCapture={(e) => {
          setHot(false);
          if (!carries(e)) return;
          e.preventDefault();
          e.stopPropagation();
          void take(Array.from(e.dataTransfer.files));
        }}
        tabIndex={active === null ? 0 : -1}
        onFocus={(e) => {
          if (e.target === e.currentTarget) openEnd();
        }}
        onMouseDown={(e) => {
          // the empty ground around the blocks: carry on at the end
          if (e.target !== e.currentTarget || e.button !== 0) return;
          e.preventDefault();
          openEnd();
        }}
        // rendered links and handles are text to edit here, not places to go
        onClickCapture={(e) => {
          if ((e.target as Element).closest("a")) e.preventDefault();
        }}
      >
        {empty && active === null && <p className="mde__ph">{placeholder}</p>}

        {blocks.map((src, i) =>
          i === active ? (
            <Fragment key={`live-${i}`}>
              {/* its children are drawn by lib/livemd, never by React: it is given none */}
              <div
                ref={attach}
                className="mde__live"
                data-kind={here}
                contentEditable
                suppressContentEditableWarning
                role="textbox"
                aria-multiline="true"
                aria-label={label}
                data-ph={blocks.length === 1 ? placeholder : undefined}
                // misspellings are underlined, never changed: the system's autocorrect
                // would make a lone "i" an "I", and a handle or a term something else
                spellCheck
                autoCorrect="off"
                onInput={(e) => {
                  const ev = e.nativeEvent as InputEvent;
                  if (ev.isComposing) return;
                  const deleting = ev.inputType?.startsWith("delete");
                  typed(e.currentTarget, deleting ? "deleting" : "typing", ev.inputType === "insertText" && /\s/.test(ev.data ?? ""));
                }}
                // a composed word (an accent, a kana run) is drawn once it is finished
                onCompositionEnd={(e) => typed(e.currentTarget, "typing")}
                onKeyDown={keys}
                onCopy={copy}
                onCut={copy}
                onPaste={pasted}
                onDrop={(e) => e.preventDefault()}
              />
              {/* a picture's source says little about it, so it is drawn under it as it is sized */}
              {picture && file && (
                <div className="mde__pic">
                  <PictureSize value={picture.size} own={file} onChange={resize} />
                  <View src={src} resolve={resolve} />
                </div>
              )}
            </Fragment>
          ) : src.trim() === "" ? null : (
            <div key={`view-${i}`} className="mde__blk" data-kind={kindOf(src)} onMouseDown={pick(i)}>
              <View src={src} resolve={resolve} />
            </div>
          ),
        )}
      </div>
      {refused && (
        <p role="alert" className="mono plain acc mde__refused">
          {refused}
        </p>
      )}
      {mentions.menu}
    </div>
  );
}
