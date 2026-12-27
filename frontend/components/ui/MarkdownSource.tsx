"use client";

import { useLayoutEffect, useRef, useState, type ClipboardEvent, type KeyboardEvent } from "react";
import { paintLive, placeLive, readLive, selectionOf, showMarks } from "@/lib/livemd";
import { copied, tabAt, untypeIndent } from "@/lib/mdlist";
import { inEmptyPair, typeDollar, untypeDollar, withoutPartner } from "@/lib/mdpairs";
import { useHistory } from "@/lib/history";
import { useMentions } from "./MentionMenu";

type Moment = { src: string; at: number };

/**
 * Markdown as the editor draws the line being written, on every line at once:
 * the words styled as they read and every mark beside them, dimmed. It can be
 * typed in — Enter is a new line, a paste is plain text, ⌘Z steps back a word,
 * an @ offers handles as the editor does — and hands back plain Markdown. For showing what is typed next to what it
 * makes; the editor itself is `MarkdownEditor`.
 */
export function MarkdownSource({
  value,
  onChange,
  label,
  placeholder,
}: {
  value: string;
  onChange: (v: string) => void;
  /** what it is, for a screen reader */
  label: string;
  placeholder?: string;
}) {
  const el = useRef<HTMLDivElement>(null);
  /** the source the DOM holds, so a value this box sent back is not drawn twice */
  const drawn = useRef<string | null>(null);
  /** the source last kept for undo, so one moment is never kept twice */
  const kept = useRef<string | null>(null);
  /** set when the writer comes in or steps through undo: the next change starts a step */
  const fresh = useRef(true);
  const history = useHistory<Moment>();
  /** the text the server sends, so the box has its size and words before the script draws it */
  const [first] = useState(value);

  const paint = (node: HTMLElement, src: string, at = -1) => {
    paintLive(node, src, withoutPartner(src, inEmptyPair(src, at) ? at : null));
    showMarks(node, 0, src.length);
    drawn.current = src;
  };

  const caretIn = (node: HTMLElement, src: string) => selectionOf(node) ?? { start: src.length, end: src.length };

  /** Keeps the source as it is now, for undo to come back to. */
  const remember = (at: number) => {
    const src = drawn.current;
    if (src === null || src === kept.current) return;
    history.keep({ src, at });
    kept.current = src;
  };

  // a value from outside — the first, or the sample put back — is drawn as it
  // is, and what it replaced is a step undo can come back to
  useLayoutEffect(() => {
    if (!el.current || drawn.current === value) return;
    remember(drawn.current?.length ?? 0);
    paint(el.current, value);
    // `remember` and `paint` only read refs
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);

  /** Draws `src`, puts the caret at `at`…`end`, and hands it on. */
  const redraw = (node: HTMLElement, src: string, at: number, end = at) => {
    paint(node, src, at);
    if (document.activeElement === node) {
      placeLive(node, at, end);
      showMarks(node, 0, src.length);
    }
    onChange(src);
  };

  const step = (node: HTMLElement, back: boolean) => {
    const src = drawn.current ?? "";
    const now = { src, at: caretIn(node, src).start };
    const to = back ? history.undo(now) : history.redo(now);
    if (!to) return;
    kept.current = null;
    fresh.current = true;
    redraw(node, to.src, to.at);
  };

  const typed = (node: HTMLDivElement, word: boolean) => {
    const src = readLive(node);
    const sel = caretIn(node, src);
    // a word is a step, and so is the first change after coming in; the moment
    // kept is the one before this keystroke, with the caret where it was
    if (word || fresh.current) remember(sel.start - 1);
    fresh.current = false;
    redraw(node, src, sel.start, sel.end);
    mentions.look(src, sel.start);
  };

  /** Replaces `from`…`to` (the selection, unless said) with `text`, as one step of undo, and leaves the caret after it or at `at`. */
  const insert = (node: HTMLDivElement, text: string, from?: number, to?: number, at?: number) => {
    const src = drawn.current ?? "";
    const sel = caretIn(node, src);
    const [a, b] = [from ?? sel.start, to ?? sel.end];
    remember(sel.start);
    fresh.current = false;
    redraw(node, src.slice(0, a) + text + src.slice(b), at ?? a + text.length);
  };

  /** What `$` and Backspace do in the editor, they do here. False when it is the browser's to do. */
  const edited = (node: HTMLDivElement, e: InputEvent) => {
    const src = drawn.current ?? "";
    const { start, end } = caretIn(node, src);
    if (start !== end) return false;
    const act = e.inputType === "deleteContentBackward" ? untypeDollar(src, start) ?? untypeIndent(src, start)
      : e.inputType === "insertText" && e.data === "$" ? typeDollar(src, start) : null;
    if (act) insert(node, act.text, act.from, act.to, act.select[0]);
    return !!act;
  };

  // a handle chosen from the menu replaces what was typed of it
  const mentions = useMentions((from, to, text) => {
    if (el.current) insert(el.current, text, from, to);
  });

  /**
   * The browser's own editing is kept to typing and deleting, as in the
   * editor: its undo and redo (the Edit menu's included) are this box's, a
   * phone keyboard's Enter is a new line, and its bold and italic would write
   * tags Markdown cannot say. Wiping out a selection is a step of its own.
   */
  const attach = (node: HTMLDivElement | null) => {
    el.current = node;
    if (!node) return;
    const before = (e: InputEvent) => {
      const t = e.inputType;
      if (t === "historyUndo" || t === "historyRedo") step(node, t === "historyUndo");
      else if (t === "insertParagraph" || t === "insertLineBreak") insert(node, "\n");
      else if (edited(node, e)) {
        // done
      } else if (t.startsWith("delete")) {
        const sel = selectionOf(node);
        if (sel && sel.start !== sel.end) remember(sel.start);
        return;
      } else if (!t.startsWith("format")) return;
      e.preventDefault();
    };
    node.addEventListener("beforeinput", before);
    return () => node.removeEventListener("beforeinput", before);
  };

  const keys = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.nativeEvent.isComposing || mentions.key(e)) return;
    const cmd = e.metaKey || e.ctrlKey;
    const key = e.key.toLowerCase();
    if (cmd && (key === "z" || key === "y")) {
      e.preventDefault();
      step(e.currentTarget, key === "z" && !e.shiftKey);
    } else if (e.key === "Enter" && !cmd) {
      e.preventDefault();
      insert(e.currentTarget, "\n");
    } else if (e.key === "Tab" && !cmd && !e.altKey) {
      const node = e.currentTarget;
      const src = drawn.current ?? "";
      const { start, end } = caretIn(node, src);
      const act = tabAt(src, start, end, e.shiftKey ? -1 : 1);
      if (!act) return;
      e.preventDefault();
      const next = src.slice(0, act.from) + act.text + src.slice(act.to);
      if (next === src) return;
      remember(start);
      fresh.current = false;
      redraw(node, next, act.select[0], act.select[1]);
    } else if (e.key === "Escape") {
      // Tab indents; from here the next one goes on to the next box
      e.currentTarget.blur();
    }
  };

  /** A copy is the Markdown itself, hidden indents and all. */
  const copy = (e: ClipboardEvent<HTMLDivElement>) => {
    const node = e.currentTarget;
    const { start, end } = caretIn(node, drawn.current ?? "");
    if (start === end) return;
    e.preventDefault();
    const text = copied(drawn.current ?? "", start, end);
    e.clipboardData.setData("text/plain", text);
    if (e.type === "cut") insert(node, "", end - text.length, end);
  };

  const pasted = (e: ClipboardEvent<HTMLDivElement>) => {
    e.preventDefault();
    insert(e.currentTarget, e.clipboardData.getData("text/plain").replace(/\r\n/g, "\n"));
  };

  return (
    <>
      {/* React gives it the first value as plain text, once, and never changes
          that child, so it never touches what lib/livemd draws over it */}
      <div
        ref={attach}
        className="mde__live"
        contentEditable
        suppressContentEditableWarning
        role="textbox"
        aria-multiline="true"
        aria-label={label}
        data-ph={placeholder}
        spellCheck={false}
        autoCorrect="off"
        onInput={(e) => {
          const ev = e.nativeEvent as InputEvent;
          if (ev.isComposing) return;
          typed(e.currentTarget, ev.inputType === "insertText" && /\s/.test(ev.data ?? ""));
        }}
        // a composed word (an accent, a kana run) is drawn once it is finished
        onCompositionEnd={(e) => typed(e.currentTarget, false)}
        onFocus={() => (fresh.current = true)}
        onBlur={mentions.close}
        onKeyDown={keys}
        onCopy={copy}
        onCut={copy}
        onPaste={pasted}
        onDrop={(e) => e.preventDefault()}
      >
        {first}
      </div>
      {mentions.menu}
    </>
  );
}
