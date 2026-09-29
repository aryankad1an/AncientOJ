"use client";

import { useCallback, useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { Resizer, clampPct } from "./Resizer";

const MIN = 24;
const MAX = 72;

const clamp = (n: number) => clampPct(n, MIN, MAX);

/** Where the panes stop sitting side by side; the same width as `.sp` in globals.css. */
const STACKED = "(max-width: 1000px)";

/** Two columns with a draggable divider; the second can be taken away. Stacks under 1000px. */
export function SplitPane({
  open,
  main,
  side,
  /** the side's share of the width, in percent */
  initial = 46,
  label = "editor",
}: {
  open: boolean;
  main: ReactNode;
  side: ReactNode;
  initial?: number;
  label?: string;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [pct, setPct] = useState(initial);
  const [dragging, setDragging] = useState(false);
  const sideRef = useRef<HTMLDivElement>(null);
  const wasOpen = useRef(open);

  // Stacked, the side opens under the whole of the main pane, a long way below
  // the button that opened it — so opening it goes to it. Side by side it is
  // already in view, and the page stays where it is.
  useEffect(() => {
    if (open && !wasOpen.current && window.matchMedia(STACKED).matches) {
      const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      sideRef.current?.scrollIntoView({ block: "start", behavior: still ? "auto" : "smooth" });
    }
    wasOpen.current = open;
  }, [open]);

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
      data-drag={dragging || undefined}
      style={{ "--sp": `${pct}%` } as CSSProperties}
    >
      <div className="sp__main">{main}</div>

      <div
        className="sp__bar"
        onPointerDownCapture={() => setDragging(true)}
        onPointerUpCapture={() => setDragging(false)}
      >
        <Resizer
          axis="x"
          hidden={!open}
          label={`Resize ${label}`}
          onMove={move}
          onNudge={(step) => setPct((p) => clamp(p - step * 2))}
          onReset={() => setPct(initial)}
        />
      </div>

      <div ref={sideRef} className="sp__side" aria-hidden={!open} inert={!open || undefined}>
        <div className="sp__side-in">{side}</div>
      </div>
    </div>
  );
}
