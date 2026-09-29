"use client";

import { useCallback, useMemo, useRef, useState, type RefObject } from "react";
import type { Language } from "@/lib/content";
import { bufferWords, subsequence } from "@/lib/editor";
import { write } from "@/lib/textarea";

export type Item = { label: string; detail: string; insert: string; snippet: boolean };

const WORD_BEFORE = /[A-Za-z_]\w*$/;
const MAX_ITEMS = 9;

/** roughly one row of the menu, used only to decide which way it opens */
const ROW = 26;

type Menu = {
  items: Item[];
  /** where the word being completed starts */
  at: number;
  line: number;
  col: number;
  /** the caret is near the floor of the pane, so open upward instead */
  above: boolean;
};

/**
 * What to suggest for the word under the caret. The ordering is the design:
 * snippet trigger, then names already in the file, then the language, then
 * looser camelCase matches.
 */
export function useCompletion({
  language,
  target,
  scroller,
  cell,
  padding,
  onAccepted,
}: {
  language: Language;
  target: RefObject<HTMLTextAreaElement | null>;
  scroller: RefObject<HTMLDivElement | null>;
  cell: { w: number; h: number };
  padding: { x: number; y: number };
  /** the text changed underneath us, so the caret readout needs refreshing */
  onAccepted: () => void;
}) {
  const [menu, setMenu] = useState<Menu | null>(null);
  const [pick, setPick] = useState(0);

  /* mirrored into refs: the key handler can run several times before a re-render */
  const menuNow = useRef<Menu | null>(null);
  const pickNow = useRef(0);

  const choose = useCallback((n: number) => {
    pickNow.current = n;
    setPick(n);
  }, []);

  const close = useCallback(() => {
    menuNow.current = null;
    setMenu(null);
  }, []);

  /** word → highlight class, and the set of names the language already owns */
  const known = useMemo(() => {
    const m = new Set<string>();
    language.keywords.forEach((w) => m.add(w));
    language.types.forEach((w) => m.add(w));
    language.builtins.forEach((w) => m.add(w));
    return m;
  }, [language]);

  const snippets = useMemo<Item[]>(
    () =>
      language.snippets.map((s) => ({
        label: s.trigger,
        detail: s.label,
        insert: s.body,
        snippet: true,
      })),
    [language],
  );

  const vocabulary = useMemo<Item[]>(
    () => [
      ...language.keywords.map((w) => ({ label: w, detail: "keyword", insert: w, snippet: false })),
      ...language.types.map((w) => ({ label: w, detail: "type", insert: w, snippet: false })),
      ...language.builtins.map((w) => ({ label: w, detail: "library", insert: w, snippet: false })),
    ],
    [language],
  );

  const suggest = useCallback(() => {
    const el = target.current;
    if (!el) return;
    const pos = el.selectionStart;
    if (pos !== el.selectionEnd) return close();

    const before = el.value.slice(0, pos);
    const word = before.match(WORD_BEFORE)?.[0] ?? "";
    if (word.length < 1) return close();

    const lower = word.toLowerCase();
    const seen = new Set<string>();
    const items: Item[] = [];

    const add = (i: Item) => {
      // an exact word is worth offering only when it expands into something
      if (seen.has(i.label) || (!i.snippet && i.label === word)) return;
      if (items.length >= MAX_ITEMS) return;
      seen.add(i.label);
      items.push(i);
    };

    const starts = (label: string) => label.toLowerCase().startsWith(lower);
    const own = bufferWords(el.value, pos, (w) => known.has(w));
    const mine = (w: string): Item => ({ label: w, detail: "in file", insert: w, snippet: false });

    snippets.filter((i) => starts(i.label)).forEach(add);
    own.filter(starts).forEach((w) => add(mine(w)));
    vocabulary.filter((i) => starts(i.label)).forEach(add);

    if (items.length < MAX_ITEMS && word.length >= 2) {
      const loose = (label: string) => !starts(label) && subsequence(lower, label);
      own.filter(loose).forEach((w) => add(mine(w)));
      vocabulary.filter((i) => loose(i.label)).forEach(add);
    }

    if (items.length === 0) return close();

    const line = before.split("\n").length - 1;

    /* The menu lives inside the scroller, so near the last visible line it
       would be cut off. Measure once, on open, and flip it above the caret. */
    const sc = scroller.current;
    const below = padding.y + (line + 1) * cell.h - (sc?.scrollTop ?? 0);
    const above = sc ? below + items.length * ROW + 8 > sc.clientHeight : false;

    const next: Menu = {
      items,
      at: pos - word.length,
      line,
      col: pos - before.lastIndexOf("\n") - 1,
      above,
    };
    menuNow.current = next;
    setMenu(next);
    choose(0);
  }, [snippets, vocabulary, known, cell, padding, target, scroller, close, choose]);

  /** Drop the snippet in, matching the current line's indent, caret at `$`. */
  const accept = useCallback(
    (item: Item) => {
      const el = target.current;
      const open = menuNow.current;
      if (!el || !open) return;
      const start = open.at;
      const end = el.selectionStart;

      const lineStart = el.value.lastIndexOf("\n", start - 1) + 1;
      const pad = el.value.slice(lineStart, start).match(/^[ \t]*/)?.[0] ?? "";
      const body = item.insert.replace(/\n/g, "\n" + pad);
      const hole = body.indexOf("$");
      const text = hole === -1 ? body : body.replace("$", "");

      close();
      write(el, start, end, text);
      const caret = start + (hole === -1 ? text.length : hole);
      el.setSelectionRange(caret, caret);
      onAccepted();
    },
    [target, close, onAccepted],
  );

  /** Keys the menu claims while it is open. Returns true when it took one. */
  const onKeyDown = useCallback(
    (e: { key: string; preventDefault: () => void }) => {
      const open = menuNow.current;
      if (!open) return false;
      const n = open.items.length;

      if (e.key === "ArrowDown") {
        e.preventDefault();
        choose((pickNow.current + 1) % n);
        return true;
      }
      if (e.key === "ArrowUp") {
        e.preventDefault();
        choose((pickNow.current - 1 + n) % n);
        return true;
      }
      if (e.key === "Enter" || e.key === "Tab") {
        e.preventDefault();
        accept(open.items[pickNow.current]);
        return true;
      }
      if (e.key === "Escape") {
        e.preventDefault();
        close();
        return true;
      }
      return false;
    },
    [accept, close, choose],
  );

  return { menu, pick, suggest, accept, close, onKeyDown };
}

/** The menu itself, positioned in the editor canvas's own coordinates. */
export function CompletionMenu({
  menu,
  pick,
  cell,
  padding,
  onAccept,
}: {
  menu: Menu;
  pick: number;
  cell: { w: number; h: number };
  padding: { x: number; y: number };
  onAccept: (item: Item) => void;
}) {
  return (
    <ul
      className="ed__ac"
      role="listbox"
      aria-label="Completions"
      data-above={menu.above || undefined}
      style={{
        top: padding.y + (menu.above ? menu.line : menu.line + 1) * cell.h,
        left: padding.x + menu.col * cell.w,
      }}
    >
      {menu.items.map((it, i) => (
        <li key={it.label} role="option" aria-selected={i === pick} data-on={i === pick}>
          <button
            type="button"
            tabIndex={-1}
            // blur would close the menu before the click landed
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => onAccept(it)}
          >
            <span className="ed__ac-l">{it.label}</span>
            <span className="ed__ac-d dim">{it.detail}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}
