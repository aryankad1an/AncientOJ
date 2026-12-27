"use client";

import { useState } from "react";
import { spot } from "./Spot";

/** Keep a percentage inside its bounds. Both users of `Resizer` need this. */
export const clampPct = (n: number, min: number, max: number) =>
  Math.min(max, Math.max(min, n));

/**
 * The one drag handle: drag to size, arrows to nudge, double-click to reset.
 * Reports the raw pointer position rather than a delta, which accumulates error.
 */
export function Resizer({
  axis,
  onMove,
  onNudge,
  onReset,
  label,
  hidden = false,
  at,
}: {
  /** the axis the drag changes: "x" for a vertical bar, "y" for a horizontal one */
  axis: "x" | "y";
  onMove: (client: number) => void;
  /** one step from an arrow key, -1 or 1 */
  onNudge?: (step: number) => void;
  onReset?: () => void;
  label: string;
  hidden?: boolean;
  /** the place a tip knows it by */
  at?: string;
}) {
  const [drag, setDrag] = useState(false);

  const keys: Record<string, number> =
    axis === "x" ? { ArrowLeft: -1, ArrowRight: 1 } : { ArrowUp: -1, ArrowDown: 1 };

  return (
    <div
      className="rsz"
      data-axis={axis}
      data-drag={drag || undefined}
      role="separator"
      aria-orientation={axis === "x" ? "vertical" : "horizontal"}
      aria-label={label}
      aria-hidden={hidden || undefined}
      tabIndex={hidden ? -1 : 0}
      onPointerDown={(e) => {
        e.preventDefault();
        e.currentTarget.setPointerCapture(e.pointerId);
        setDrag(true);
      }}
      onPointerMove={(e) => {
        if (drag) onMove(axis === "x" ? e.clientX : e.clientY);
      }}
      onPointerUp={(e) => {
        e.currentTarget.releasePointerCapture(e.pointerId);
        setDrag(false);
      }}
      onPointerCancel={() => setDrag(false)}
      onKeyDown={(e) => {
        const step = keys[e.key];
        if (step) {
          e.preventDefault();
          onNudge?.(step);
        } else if (e.key === "Home") {
          e.preventDefault();
          onReset?.();
        }
      }}
      onDoubleClick={onReset}
    >
      <span className="rsz__grip" aria-hidden {...spot(!hidden && at)} />
    </div>
  );
}
