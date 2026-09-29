"use client";

import {
  useLayoutEffect,
  useRef,
  useState,
  type ClipboardEvent,
  type FocusEvent,
  type KeyboardEvent,
  type MouseEvent,
} from "react";
import Link from "next/link";
import { RichText } from "./RichText";
import { ToolIcon } from "./EditorIcons";
import { parseMarkdown } from "@/lib/markdown";
import { applyTool, SHORTCUT, type Edit, type Tool } from "@/lib/mdedit";
import { enterAt, joinBlocks, kindOf, segment, sourceOffset, type Kind } from "@/lib/mdblocks";
import { paintLive, placeLive, readLive, selectionOf, showMarks } from "@/lib/livemd";
import { helpHref } from "@/lib/help";
import { useHydrated } from "@/lib/drafts";

type ToolDef = { tool: Tool; label: string; key?: string };

/** Three groups, in the order a writer reaches for them: marks, blocks, inserts. */
const GROUPS: ToolDef[][] = [
  [
    { tool: "bold", label: "Bold", key: "B" },
    { tool: "italic", label: "Italic", key: "I" },
    { tool: "code", label: "Inline code", key: "E" },
    { tool: "link", label: "Link", key: "K" },
  ],
  [
    { tool: "heading", label: "Heading" },
    { tool: "quote", label: "Quote" },
    { tool: "bullets", label: "Bulleted list" },
    { tool: "numbers", label: "Numbered list" },
  ],
  [
    { tool: "block", label: "Code block" },
    { tool: "maths", label: "Maths" },
    { tool: "mention", label: "Mention someone" },
  ],
];

const TOOLS = GROUPS.flat();

/** The tool that shows as pressed while the caret is in a block of this kind. */
const PRESSED: Partial<Record<Kind, Tool>> = {
  h2: "heading",
  h3: "heading",
  h4: "heading",
  quote: "quote",
  list: "bullets",
  olist: "numbers",
  code: "block",
};

/** A block the caret can simply carry on in; after anything else a new line starts. */
const CONTINUES = new Set<Kind>(["p", "list", "olist", "quote"]);

/** How many steps back undo keeps. */
const HISTORY = 200;

/** ⌘ on a Mac, ctrl elsewhere — asked only once the browser has taken over, so the server's answer matches. */
const modKey = (hydrated: boolean) =>
  hydrated && /Mac|iP(hone|ad)/.test(navigator.platform) ? "⌘" : "ctrl ";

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
}) {
  // asked to take focus on arrival, it arrives already open at the end
  const [start] = useState(() => (autoFocus ? endOf(segment(value)) : ([segment(value), null] as const)));
  const [blocks, setBlocks] = useState<string[]>(start[0]);
  const [seen, setSeen] = useState(value);
  const [active, setActive] = useState<number | null>(start[1]);
  /** bumped when the open block must be drawn again from its source by the effect — opening it, undo, redo */
  const [paints, setPaints] = useState(0);
  /** roving focus: the toolbar is one tab stop, and the arrows move inside it */
  const [cur, setCur] = useState(0);
  const live = useRef<HTMLDivElement | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const bar = useRef<HTMLDivElement>(null);
  const want = useRef<Want | null>(start[1] === null ? null : { at: start[0][start[1]].length });
  const past = useRef<Snap[]>([]);
  const future = useRef<Snap[]>([]);
  const mod = modKey(useHydrated());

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
  const remember = () => {
    past.current.push({ blocks, active, at: caret() });
    if (past.current.length > HISTORY) past.current.shift();
    future.current = [];
  };

  const restore = (s: Snap) => {
    want.current = { at: s.at };
    commit(s.blocks);
    setActive(s.active);
    setPaints((n) => n + 1);
  };

  const undo = () => {
    const s = past.current.pop();
    if (!s) return;
    future.current.push({ blocks, active, at: caret() });
    restore(s);
  };

  const redo = () => {
    const s = future.current.pop();
    if (!s) return;
    past.current.push({ blocks, active, at: caret() });
    restore(s);
  };

  /** The open block becomes `src`: kept, drawn again at once, and the selection put back at `start`..`end`. */
  const redraw = (src: string, start: number, end = start) => {
    const el = live.current;
    if (active === null || !el) return;
    remember();
    const next = [...blocks];
    next[active] = src;
    commit(next);
    paintLive(el, src);
    placeLive(el, start, end);
  };

  /**
   * Moves the caret into block `target` at `at`. The block being left is
   * settled first — split into the blocks it now holds, so a pasted page or a
   * typed blank line becomes what it is — and `target` is shifted to match.
   */
  const go = (list: string[], target: number, at: number, from: number | null = active, end = at) => {
    let next = list;
    let to = target;
    if (from !== null && from !== target && from < list.length) {
      const parts = segment(list[from]);
      next = [...list.slice(0, from), ...parts, ...list.slice(from + 1)];
      if (target > from) to = target + parts.length - 1;
    }
    want.current = { at, end };
    commit(next);
    setActive(to);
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

  /** Enter, and Shift+Enter: a new block, the next item, or a line inside this one. */
  const enter = (shift: boolean) => {
    const el = live.current;
    if (active === null || !el) return;
    const i = active;
    const sel = selectionOf(el) ?? { start: blocks[i].length, end: blocks[i].length };
    const src = blocks[i].slice(0, sel.start) + blocks[i].slice(sel.end);
    const at = sel.start;
    const act = shift ? ({ k: "newline" } as const) : enterAt(src, at);
    if (act.k === "newline") return redraw(`${src.slice(0, at)}\n${src.slice(at)}`, at + 1);
    if (act.k === "edit") return redraw(applied(src, act.edit), act.edit.select[0]);
    remember();
    const next = [...blocks];
    next.splice(i, 1, act.before, act.after);
    go(next, i + 1, 0);
  };

  // the latest state, for the native listeners and the focus check that runs a frame after a blur
  const latest = useRef<{
    blocks: string[];
    active: number | null;
    commit: (next: string[]) => void;
    undo: () => void;
    redo: () => void;
    enter: (shift: boolean) => void;
  }>({ blocks, active, commit, undo, redo, enter: () => {} });

  useLayoutEffect(() => {
    latest.current = { blocks, active, commit, undo, redo, enter };
  });

  // A block just opened, or brought back by undo, is drawn from its source and
  // given the caret. Typing draws in its own handler, so this is not run per key.
  useLayoutEffect(() => {
    const el = live.current;
    const { blocks: now, active: a } = latest.current;
    if (!el || a === null) return;
    paintLive(el, now[a] ?? "");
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
      const { blocks: now, active: a, commit: keep } = latest.current;
      if (a === null) return;
      keep([...now.slice(0, a), ...segment(now[a] ?? ""), ...now.slice(a + 1)]);
      setActive(null);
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
      const { undo: back, redo: again, enter: newline } = latest.current;
      if (e.inputType === "historyUndo") back();
      else if (e.inputType === "historyRedo") again();
      else if (e.inputType === "insertParagraph") newline(false);
      else if (e.inputType === "insertLineBreak") newline(true);
      else if (!e.inputType.startsWith("format")) return;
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
  const typed = (el: HTMLDivElement, word: boolean) => {
    if (active === null) return;
    const src = readLive(el);
    const sel = selectionOf(el) ?? { start: src.length, end: src.length };
    // a word is one step of undo
    if (word) remember();
    const next = [...blocks];
    next[active] = src;
    commit(next);
    paintLive(el, src);
    placeLive(el, sel.start, sel.end);
  };

  const pasted = (e: ClipboardEvent<HTMLDivElement>) => {
    e.preventDefault();
    const el = live.current;
    if (active === null || !el) return;
    const text = e.clipboardData.getData("text/plain").replace(/\r\n/g, "\n");
    const src = blocks[active];
    const sel = selectionOf(el) ?? { start: src.length, end: src.length };
    redraw(src.slice(0, sel.start) + text + src.slice(sel.end), sel.start + text.length);
  };

  const keys = (e: KeyboardEvent<HTMLDivElement>) => {
    if (active === null || e.nativeEvent.isComposing) return;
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

  const rove = (e: KeyboardEvent<HTMLDivElement>) => {
    const step = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    const jump = e.key === "Home" ? 0 : e.key === "End" ? TOOLS.length - 1 : null;
    if (!step && jump === null) return;
    e.preventDefault();
    const next = jump ?? (cur + step + TOOLS.length) % TOOLS.length;
    setCur(next);
    bar.current?.querySelectorAll<HTMLButtonElement>("button")[next]?.focus();
  };

  const here = active !== null ? kindOf(blocks[active] ?? "") : null;
  const pressed = here ? PRESSED[here] : undefined;
  const empty = blocks.every((b) => b.trim() === "");

  return (
    <div className="mde" data-variant={variant} ref={root} onBlur={blurred}>
      <div className="mde__bar">
        <div
          ref={bar}
          className="mde__tools"
          role="toolbar"
          aria-label={`${label} formatting`}
          onKeyDown={rove}
        >
          {GROUPS.map((group, g) => (
            <span className="mde__grp" key={g}>
              {group.map((t) => {
                const i = TOOLS.indexOf(t);
                return (
                  <button
                    key={t.tool}
                    type="button"
                    className="mde__tool"
                    data-tool={t.tool}
                    tabIndex={i === cur ? 0 : -1}
                    aria-label={t.label}
                    aria-pressed={pressed === t.tool}
                    title={t.key ? `${t.label} · ${mod}${t.key}` : t.label}
                    // the caret stays in the text; a click that took focus would lose the selection
                    onMouseDown={(e) => e.preventDefault()}
                    onFocus={() => setCur(i)}
                    onClick={() => runTool(t.tool)}
                  >
                    <ToolIcon tool={t.tool} />
                  </button>
                );
              })}
            </span>
          ))}
        </div>

        {/* a new tab, so reading the help never takes the writer away from the text */}
        <Link className="mono dim mde__help" href={helpHref("writing")} target="_blank">
          markdown help<span className="sr-only"> (opens in a new tab)</span>
        </Link>
      </div>

      <div
        className="mde__doc"
        role="group"
        aria-label={label}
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
            // its children are drawn by lib/livemd, never by React: it is given none
            <div
              key={`live-${i}`}
              ref={attach}
              className="mde__live"
              data-kind={kindOf(src)}
              contentEditable
              suppressContentEditableWarning
              role="textbox"
              aria-multiline="true"
              aria-label={label}
              data-ph={blocks.length === 1 ? placeholder : undefined}
              spellCheck
              onInput={(e) => {
                const ev = e.nativeEvent as InputEvent;
                if (ev.isComposing) return;
                typed(e.currentTarget, ev.inputType === "insertText" && /\s/.test(ev.data ?? ""));
              }}
              // a composed word (an accent, a kana run) is drawn once it is finished
              onCompositionEnd={(e) => typed(e.currentTarget, false)}
              onKeyDown={keys}
              onPaste={pasted}
              onDrop={(e) => e.preventDefault()}
            />
          ) : src.trim() === "" ? null : (
            <div key={`view-${i}`} className="mde__blk" data-kind={kindOf(src)} onMouseDown={pick(i)}>
              <RichText blocks={parseMarkdown(src)} />
            </div>
          ),
        )}
      </div>
    </div>
  );
}
