/**
 * Keeps an element where it is on screen while the page changes around it: a
 * page of a list swapped under its pager, or an entry put on or taken off
 * the home page from a list that keeps it where it is. Without it the reader is left looking at whatever
 * slid into its place, and Safari, which does no scroll anchoring of its own,
 * can drop them somewhere else entirely.
 *
 * `hold()` notes where the element is now. When `settled` next changes, after
 * the DOM has updated and before it paints, the page scrolls by however far
 * the element moved.
 */
import { useLayoutEffect, useRef } from "react";

/** Where it is: a marker with no box of its own (hidden, say) stands for whatever holds it. */
function topOf(el: Element | null): number | null {
  for (let at = el; at; at = at.parentElement) {
    if (at.getClientRects().length > 0) return at.getBoundingClientRect().top;
  }
  return null;
}

export function useHold<T extends HTMLElement>(settled: unknown) {
  const ref = useRef<T>(null);
  const was = useRef<number | null>(null);

  useLayoutEffect(() => {
    if (was.current === null) return;
    const now = topOf(ref.current);
    if (now !== null) window.scrollBy(0, now - was.current);
    was.current = null;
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
