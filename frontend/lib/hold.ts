/**
 * Keeps an element where it is on screen while the page changes around it: a
 * page of a list swapped under its pager, or an entry put on or taken off the
 * home page from a list that keeps it where it is. Without it the reader is
 * left looking at whatever slid into its place, and Safari, which does no
 * scroll anchoring of its own, can drop them somewhere else entirely.
 *
 * `hold()` notes where the element is now. When `settled` next changes, after
 * the DOM has updated and before it paints, the page scrolls by however far
 * the element moved. It is held a little longer, as a row may grow once what is
 * asked for after it has come, and let go as soon as the reader does anything.
 */
import { useLayoutEffect, useRef } from "react";

/** Where it is: a marker with no box of its own (hidden, say) stands for whatever holds it. */
function topOf(el: Element | null): number | null {
  for (let at = el; at; at = at.parentElement) {
    if (at.getClientRects().length > 0) return at.getBoundingClientRect().top;
  }
  return null;
}

/** How long it is held for what comes late, in ms. */
const LATE = 1500;

/** What a reader does to move the page, or to go on to something else. */
export const MOVES = ["wheel", "touchstart", "pointerdown", "keydown"] as const;

export function useHold<T extends HTMLElement>(settled: unknown) {
  const ref = useRef<T>(null);
  const was = useRef<number | null>(null);

  useLayoutEffect(() => {
    const at = was.current;
    if (at === null) return;
    was.current = null;
    const back = () => {
      const now = topOf(ref.current);
      if (now !== null && now !== at) window.scrollBy(0, now - at);
    };
    back();
    const grown = new ResizeObserver(back);
    grown.observe(document.body);
    const done = new AbortController();
    const stop = () => {
      grown.disconnect();
      clearTimeout(timer);
      done.abort();
    };
    const timer = setTimeout(stop, LATE);
    for (const move of MOVES) window.addEventListener(move, stop, { capture: true, passive: true, signal: done.signal });
    return stop;
  }, [settled]);

  return {
    ref,
    hold: () => {
      was.current = topOf(ref.current);
    },
    /** it did not move after all */
    release: () => {
      was.current = null;
    },
  };
}
