/** Whether the site has the room it needs, and the nearest size that gives it. */
"use client";

import { useSyncExternalStore } from "react";

/**
 * The smallest window every page can be used in, in CSS px. Found by a binary
 * search over each page at each side, with a mouse and with a finger: nothing
 * runs off the side or is cut, a text box is 200 wide, and what is pinned
 * leaves half the height, and 160 at the least. No layout rule changes below it.
 */
export const USABLE = { w: 292, h: 271 };

export type Size = { w: number; h: number };

export const tooSmall = ({ w, h }: Size) => w < USABLE.w || h < USABLE.h;

/** The nearest usable size of the window's own shape, and how much smaller it is drawn to fill the window. */
export function fitted({ w, h }: Size): Size & { scale: number } {
  const scale = Math.min(1, w / USABLE.w, h / USABLE.h);
  return { w: Math.ceil(w / scale), h: Math.ceil(h / scale), scale };
}

const FIELD = "input, textarea, [contenteditable=true]";

/** Something is being typed in, in the page or in the page it frames. */
function typing() {
  let at = document.activeElement;
  if (at instanceof HTMLIFrameElement) at = at.contentDocument?.activeElement ?? null;
  return !!at?.matches(FIELD);
}

let last = "";

function read() {
  // safe mode's own frame is made to fit
  if (window.frameElement) return "";
  const { clientWidth: w, clientHeight: h } = document.documentElement;
  if (!w || !h) return last;
  // a phone's keyboard may take its height from the window, which is no smaller for it
  if (last.startsWith(`${w}x`) && typing() && window.matchMedia("(pointer: coarse)").matches) return last;
  return (last = `${w}x${h}`);
}

const watch = (changed: () => void) => {
  window.addEventListener("resize", changed);
  return () => window.removeEventListener("resize", changed);
};

/** The window's size, scrollbars left out; null until it is known, and inside safe mode. */
export function useWindowSize(): Size | null {
  const at = useSyncExternalStore(watch, read, () => "");
  if (!at) return null;
  const [w, h] = at.split("x").map(Number);
  return { w, h };
}

const SAFE_KEY = "aoj:safe";

/** Safe mode is this tab's, so it is still on after a reload. */
export function isSafe() {
  try {
    return !window.frameElement && sessionStorage.getItem(SAFE_KEY) === "1";
  } catch {
    return false;
  }
}

/** Either way the page is loaded anew, which saves what was being written as leaving it does. */
export function setSafe(on: boolean) {
  try {
    if (on) sessionStorage.setItem(SAFE_KEY, "1");
    else sessionStorage.removeItem(SAFE_KEY);
  } catch {}
}
