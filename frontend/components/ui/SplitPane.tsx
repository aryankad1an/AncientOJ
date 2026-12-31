"use client";

import { useCallback, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { Resizer, clampPct } from "./Resizer";

const MIN = 24;
const MAX = 72;

const clamp = (n: number) => clampPct(n, MIN, MAX);

/** The side's opening share of the width, in percent. */
const INITIAL = 54;

/** Where the panes stop sitting side by side; the same width as `.sp` in globals.css. */
const STACKED = "(max-width: 1000px)";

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
  const sideRef = useRef<HTMLDivElement>(null);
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
      <div className="sp__main">{main}</div>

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
