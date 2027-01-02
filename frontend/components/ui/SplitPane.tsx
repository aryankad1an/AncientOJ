"use client";

import { useCallback, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode, type RefObject } from "react";
import { Resizer, clampPct } from "./Resizer";

const MIN = 24;
const MAX = 72;

const clamp = (n: number) => clampPct(n, MIN, MAX);

/** The side's opening share of the width, in percent. */
const INITIAL = 54;

/** Where the panes stop sitting side by side; the same width as `.sp` in globals.css. */
const STACKED = "(max-width: 1000px)";

/** What a reader is at: the blocks of the main pane that stay whole as its lines break anew. */
const BLOCKS = "h1, h2, h3, p, li, pre, table, figure";

/**
 * Keeps the block being read where it is while the main pane takes another
 * width, as the side opens or goes, or is dragged: what is above it grows or
 * shrinks as its lines break anew. Not every browser sees to that, and the one
 * that does drifts a little each time.
 */
function useKeptPlace(main: RefObject<HTMLElement | null>, side: RefObject<HTMLElement | null>) {
  useLayoutEffect(() => {
    const el = main.current;
    if (!el) return;
    let at: { block: Element; top: number } | null = null;
    let width = el.clientWidth;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const look = () => {
      at = null;
      if (window.scrollY <= 0 || window.matchMedia(STACKED).matches) return;
      // the side is pinned right under the bars, which is where the text comes out from
      const bars = side.current ? parseFloat(getComputedStyle(side.current).top) || 0 : 0;
      for (const block of el.querySelectorAll(BLOCKS)) {
        const box = block.getBoundingClientRect();
        if (box.height && box.top >= bars) {
          at = { block, top: box.top };
          return;
        }
      }
    };
    // once the page has come to rest
    const later = () => {
      clearTimeout(timer);
      timer = setTimeout(look, 100);
    };
    const moved = () => {
      at = null;
      later();
    };
    const ro = new ResizeObserver(() => {
      const now = el.clientWidth;
      if (now === width) return later();
      width = now;
      const by = at?.block.isConnected ? at.block.getBoundingClientRect().top - at.top : 0;
      if (now && Math.abs(by) >= 1) window.scrollBy(0, by);
    });
    ro.observe(el);
    window.addEventListener("scroll", later, { passive: true });
    window.addEventListener("wheel", moved, { passive: true });
    window.addEventListener("touchmove", moved, { passive: true });
    return () => {
      clearTimeout(timer);
      ro.disconnect();
      window.removeEventListener("scroll", later);
      window.removeEventListener("wheel", moved);
      window.removeEventListener("touchmove", moved);
    };
  }, [main, side]);
}

/** Two columns with a draggable divider; the second can be taken away. Switches panes on narrow screens, or stacks them. */
export function SplitPane({
  open,
  main,
  side,
  stack = false,
}: {
  open: boolean;
  main: ReactNode;
  side: ReactNode;
  /** on a narrow screen the side goes under the main pane, and not in its place */
  stack?: boolean;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [pct, setPct] = useState(INITIAL);
  const [dragging, setDragging] = useState(false);
  const mainRef = useRef<HTMLDivElement>(null);
  const sideRef = useRef<HTMLDivElement>(null);
  useKeptPlace(mainRef, sideRef);
  const wasOpen = useRef(open);

  useLayoutEffect(() => {
    const side = sideRef.current;
    // it is about one opening: left on, it would shorten the page the next is measured on
    if (!open) box.current?.removeAttribute("data-under");
    if (side && !stack && open && !wasOpen.current && window.matchMedia(STACKED).matches) {
      // with the masthead still in view the page stays where it is, and the pane takes the room under it
      const under = side.getBoundingClientRect().top - parseFloat(getComputedStyle(side).scrollMarginTop) > 1;
      box.current?.toggleAttribute("data-under", under);
      if (!under) side.scrollIntoView({ block: "start" });
    }
    wasOpen.current = open;
  }, [open, stack]);

  const move = useCallback((clientX: number) => {
    const r = box.current?.getBoundingClientRect();
    if (!r) return;
    setPct(clamp(((r.right - clientX) / r.width) * 100));
  }, []);

  return (
    <div
      ref={box}
      className="sp"
      data-open={open}
      data-stack={stack || undefined}
      data-drag={dragging || undefined}
      style={{ "--side-share": pct } as CSSProperties}
    >
      <div ref={mainRef} className="sp__main">{main}</div>

      <div
        className="sp__bar"
        onPointerDownCapture={() => setDragging(true)}
        onPointerUpCapture={() => setDragging(false)}
        onPointerCancelCapture={() => setDragging(false)}
      >
        <Resizer
          axis="x"
          at="split"
          hidden={!open}
          label="Resize editor"
          onMove={move}
          onNudge={(step) => setPct((p) => clamp(p - step * 2))}
          onReset={() => setPct(INITIAL)}
        />
      </div>

      <div ref={sideRef} className="sp__side" aria-hidden={!open} inert={!open || undefined}>
        <div className="sp__side-in">{side}</div>
      </div>
    </div>
  );
}
