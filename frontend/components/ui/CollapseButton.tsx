"use client";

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
      <svg viewBox="0 0 12 12" aria-hidden>
        <path d="M3 4.5 L6 7.5 L9 4.5" fill="none" stroke="currentColor" strokeWidth="1.4" />
      </svg>
    </button>
  );
}
