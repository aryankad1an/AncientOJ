"use client";

import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { createPortal } from "react-dom";
import type { Who } from "@/lib/api";
import { mentionAt, whoCouldBe } from "@/lib/mentions";

type Open = { from: number; typed: string; people: Who[]; x: number; y: number };

/** How long typing has to pause before anybody is asked for. */
const PAUSE = 120;

/** Where the caret is on screen, for the menu to hang under. */
function caretBox(): { x: number; y: number } | null {
  const sel = window.getSelection();
  if (!sel?.rangeCount) return null;
  const r = sel.getRangeAt(0).getBoundingClientRect();
  return { x: r.left, y: r.bottom };
}

/**
 * Suggests handles while a mention is typed in a live editor. `look` is told
 * the source and caret after every change; `key` takes the keys the menu
 * answers to while it is open, and says whether it took one; `put` is called
 * with the range to replace and the handle chosen.
 */
export function useMentions(put: (from: number, to: number, text: string) => void) {
  const [open, setOpen] = useState<Open | null>(null);
  const [pick, setPick] = useState(0);
  const asked = useRef(0);
  const caret = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  useEffect(() => () => clearTimeout(timer.current), []);

  const close = () => {
    asked.current++;
    clearTimeout(timer.current);
    setOpen(null);
  };

  const look = (src: string, at: number) => {
    caret.current = at;
    const m = mentionAt(src, at);
    // an @ alone is enough: the menu opens on it and narrows with each letter
    if (!m) return close();
    const n = ++asked.current;
    clearTimeout(timer.current);
    timer.current = setTimeout(async () => {
      const people = await whoCouldBe(m.typed);
      // a later keystroke has asked since: this answer is out of date
      if (n !== asked.current) return;
      const box = caretBox();
      if (!people.length || !box) return setOpen(null);
      setPick(0);
      setOpen({ ...m, people, ...box });
    }, PAUSE);
  };

  const choose = (w: Who) => {
    if (!open) return;
    close();
    put(open.from, caret.current, `@${w.handle} `);
  };

  /** The menu's keys: up and down to move, Enter or Tab to choose, Escape to put it away. */
  const key = (e: KeyboardEvent): boolean => {
    if (!open) return false;
    const n = open.people.length;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      setPick((p) => (p + (e.key === "ArrowDown" ? 1 : n - 1)) % n);
    } else if ((e.key === "Enter" || e.key === "Tab") && !e.shiftKey) {
      choose(open.people[pick]);
    } else if (e.key === "Escape") {
      close();
    } else return false;
    e.preventDefault();
    return true;
  };

  // placed by the caret on screen, so it is put in the body: a box with a
  // transform or a container query between it and the page would otherwise be
  // what its fixed position is measured from
  const menu =
    open &&
    createPortal(
      <ul
        className="ed__ac mention"
        role="listbox"
        aria-label="People to mention"
        style={{ top: open.y + 4, left: open.x }}
      >
        {open.people.map((w, i) => (
          <li key={w.handle} role="option" aria-selected={i === pick} data-on={i === pick}>
            <button
              type="button"
              tabIndex={-1}
              // the editor keeps the focus, so the caret is still where the mention is
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => choose(w)}
            >
              <span className="ed__ac-l">@{w.handle}</span>
              <span className="ed__ac-d dim">{`${w.firstName} ${w.lastName}`.trim()}</span>
            </button>
          </li>
        ))}
      </ul>,
      document.body,
    );

  return { look, key, close, menu, open: open !== null };
}
