"use client";

/**
 * The site's occasional tips. Each is a line about a place that is marked on
 * the page with `spot`; which have been read, and whether they are wanted, is
 * kept in the browser. What shows them is `components/ui/SiteTips`.
 */
import { useSyncExternalStore } from "react";
import data from "@/data/tips.json";
import { readStored, subscribeStored, writeStored } from "./drafts";
import { listeners } from "./listeners";

/** `text` may hold `{mod}`, which is ⌘ or ctrl, whichever the reader has. `keys` is one about
 * the keyboard, which a touch screen is not told of. `more` is the page that says the rest. The
 * first in the list are shown first. */
export type SiteTip = { id: string; at: string; text: string; keys?: boolean; more?: { href: string; label: string } };
export const TIPS: SiteTip[] = data.tips;

/** the page has to have been left alone this long */
export const CALM_MS = 6_000;
/** and longer where the caret is in something: a pause there may be a thought */
export const WRITING_MS = 25_000;
/** between one tip and the next */
export const EVERY_MS = 5 * 60_000;
/** one gone sooner than this was not read, and is shown another time */
export const READ_MS = 1_500;

type Kept = { seen: string[]; last: number; off: boolean };
const NONE: Kept = { seen: [], last: 0, off: false };
const KEY = "aoj:tips";

/** stands in where the browser refuses storage, so the same tip is not shown for ever */
let refused: Kept | null = null;
const { on, tell } = listeners();

/** Read afresh each time: another tab may have shown one since. */
export function tipsKept(): Kept {
  if (refused) return refused;
  try {
    const got = { ...NONE, ...(JSON.parse(readStored(KEY) ?? "{}") as Partial<Kept>) };
    return Array.isArray(got.seen) ? got : NONE;
  } catch {
    return NONE;
  }
}

export function keepTips(patch: Partial<Kept>) {
  const next = { ...tipsKept(), ...patch };
  refused = writeStored(KEY, JSON.stringify(next)) ? null : next;
  tell();
}

export const markSeen = (id: string) => keepTips({ seen: [...new Set([...tipsKept().seen, id])] });

/** Told of what changes here, and in another tab. */
const subscribe = (fn: () => void) => {
  const offs = [on(fn), subscribeStored(fn)];
  return () => offs.forEach((off) => off());
};

/** Whether the reader wants tips; they do until they say otherwise. */
export const useTipsOn = () => useSyncExternalStore(subscribe, () => !tipsKept().off, () => true);

/** wider than this, a place may be a row with its words at one end */
const WIDE = 150;
/** more room than this beside the words is more than a button's own padding */
const SLACK = 60;

/** What of `el` to point at: all of it, or only what it says where that is the small part of a wide row. */
function boxOf(el: Element): DOMRect {
  const box = el.getBoundingClientRect();
  if (box.width <= WIDE) return box;
  const words = document.createRange();
  words.selectNodeContents(el);
  const said = words.getBoundingClientRect();
  return said.width && box.width - said.width > SLACK ? said : box;
}

/** Where a place is on screen now, or null while it is out of sight or something lies over it.
 * What is marked `data-untold` is only being looked at, so nothing is said about using it. */
export function placeOf(at: string): { el: Element; box: DOMRect } | null {
  for (const mark of document.querySelectorAll(`[data-spot="${at}"]:not([data-untold] *)`)) {
    const el = mark.classList.contains("spot") ? mark.firstElementChild : mark;
    // one folded away keeps its room, and is not there to be pointed at
    if (!el || el.checkVisibility?.({ visibilityProperty: true, opacityProperty: true }) === false) continue;
    const box = boxOf(el);
    if (!box.width || !box.height) continue;
    const x = box.left + box.width / 2;
    const y = box.top + box.height / 2;
    if (x < 0 || y < 0 || x > window.innerWidth || y > window.innerHeight) continue;
    const top = document.elementFromPoint(x, y);
    if (top && (el.contains(top) || top.contains(el))) return { el, box };
  }
  return null;
}

/** The first tip not read yet whose place is in sight. */
export const dueTip = (but?: string) => {
  const { seen } = tipsKept();
  const touch = matchMedia("(pointer: coarse)").matches;
  return TIPS.find((t) => t.id !== but && !seen.includes(t.id) && !(touch && t.keys) && placeOf(t.at)) ?? null;
};
