"use client";

import { useSyncExternalStore } from "react";

/** More than a browser's own bars take as they come and go, and less than any keyboard. */
export const KEYBOARD = 150;

/** What is left of the page's window, however far it is zoomed: a keyboard is laid over the rest. */
const up = () => {
  const seen = window.visualViewport;
  return !!seen && document.documentElement.clientHeight - seen.height * seen.scale > KEYBOARD;
};
const watch = (fn: () => void) => {
  window.visualViewport?.addEventListener("resize", fn);
  return () => window.visualViewport?.removeEventListener("resize", fn);
};

/** Whether an on-screen keyboard is up. No browser says so itself on every phone. */
export const useKeyboardUp = () => useSyncExternalStore(watch, up, () => false);
