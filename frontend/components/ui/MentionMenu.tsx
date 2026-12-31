"use client";

import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type RefObject } from "react";
import { createPortal } from "react-dom";
import { PeopleList } from "./PeopleList";
import type { Who } from "@/lib/api";
import { ASK_AFTER, mentionAt, whoCouldBe } from "@/lib/mentions";
import type { Hooks, Surface } from "@/lib/surface/surface";

type Open = { from: number; typed: string; people: Who[] };

/** Room between the caret's line and the menu, and between the menu and the window's edge. */
const GAP = 4;

/** Where the caret is on screen, for the menu to hang under. */
function caretBox(): { x: number; top: number; bottom: number } | null {
  const sel = window.getSelection();
  if (!sel?.rangeCount) return null;
  let r: { left: number; top?: number; bottom: number } = sel.getRangeAt(0).getBoundingClientRect();
  // a caret with nothing beside it on its line has no box of its own; the line has
  if (!r.left && !r.top && !r.bottom) {
    const n = sel.focusNode;
    const line = n instanceof Element ? n : n?.parentElement;
    if (!line) return null;
    r = line.getBoundingClientRect();
  }
  return { x: r.left, top: r.top ?? r.bottom, bottom: r.bottom };
}

/**
 * Hangs the menu under the caret, or over it where the window has no room
 * below, in the page's own coordinates: it is in the body, so it scrolls with
 * the page as the text does, and nothing has to follow the page as it moves.
 */
function place(menu: HTMLElement) {
  const at = caretBox();
  if (!at) return;
  const h = menu.offsetHeight;
  const above = at.bottom + GAP + h > window.innerHeight && at.top - GAP - h >= 0;
  // kept inside the window's right edge, where there is one to measure
  const room = document.documentElement.clientWidth;
  const x = room ? Math.max(GAP, Math.min(at.x, room - menu.offsetWidth - GAP)) : at.x;
  menu.style.left = `${x + window.scrollX}px`;
  menu.style.top = `${(above ? at.top - GAP : at.bottom + GAP) + window.scrollY}px`;
  menu.toggleAttribute("data-above", above);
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
  const list = useRef<HTMLUListElement>(null);
  const shown = open !== null;

  useEffect(() => () => clearTimeout(timer.current), []);

  // placed before it is painted, and again whenever what it lists changes
  // its height or the caret has moved on a letter
  useLayoutEffect(() => {
    if (open && list.current) place(list.current);
  }, [open]);

  // the page scrolling needs nothing; a box scrolling inside it carries the
  // text away from the page, so the menu is placed again, once a frame at most
  useEffect(() => {
    if (!shown) return;
    let frame = 0;
    const again = (e: Event) => {
      if (e.target === document || frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        if (list.current) place(list.current);
      });
    };
    const opts = { capture: true, passive: true };
    window.addEventListener("scroll", again, opts);
    window.addEventListener("resize", again, opts);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", again, opts);
      window.removeEventListener("resize", again, opts);
    };
  }, [shown]);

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
      if (!people.length || !caretBox()) return setOpen(null);
      setPick(0);
      setOpen({ ...m, people });
    }, ASK_AFTER);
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

  // in the body, so its coordinates are the page's: a box with a transform or
  // a container query between it and the page would otherwise be what its
  // position is measured from
  const menu =
    open &&
    createPortal(
      <PeopleList ref={list} aria-label="People to mention" people={open.people} at={pick} onChoose={choose} />,
      document.body,
    );

  return { look, key, close, menu };
}

/** The same for an editor of the site's own: `typed` is told of every change to its text. */
export function useMentionsIn(surface: RefObject<Surface | null>) {
  // a handle chosen from the menu replaces what was typed of it
  const mentions = useMentions((from, to, text) =>
    surface.current?.edit({ from, to, text, select: [from + text.length, from + text.length] }));
  const typed = (text: string, how: Parameters<Hooks["changed"]>[1]) => {
    const s = surface.current;
    if (s && (how === "type" || how === "erase")) mentions.look(text, s.sel.head);
    else mentions.close();
  };
  return { ...mentions, typed };
}
