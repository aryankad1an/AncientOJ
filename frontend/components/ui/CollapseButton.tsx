"use client";

import { Chevron } from "./Glyph";
import { tip } from "./Tip";

/** Chevron toggle used anywhere a section folds. Rotates to point at its state. */
export function CollapseButton({
  open,
  onToggle,
  label,
  controls,
}: {
  open: boolean;
  onToggle: () => void;
  /** what is being collapsed, e.g. "thread by nikhil" */
  label: string;
  controls?: string;
}) {
  return (
    <button
      className="clps"
      type="button"
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        onToggle();
      }}
      aria-expanded={open}
      aria-controls={controls}
      aria-label={`${open ? "Collapse" : "Expand"} ${label}`}
      {...tip(open ? "Collapse" : "Expand", true)}
    >
      <Chevron />
    </button>
  );
}
