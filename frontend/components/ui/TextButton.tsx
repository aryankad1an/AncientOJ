"use client";

import type { ReactNode } from "react";

/** A quiet verb in a line of text, where a boxed control would be too loud. */
export function TextButton({
  onClick,
  children,
  expanded,
  controls,
  disabled,
}: {
  onClick: () => void;
  children: ReactNode;
  /** set when the button opens something, so it reports that state */
  expanded?: boolean;
  /** the id of what it opens */
  controls?: string;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      className="txtbtn mono"
      onClick={onClick}
      aria-expanded={expanded}
      aria-controls={controls}
      disabled={disabled}
    >
      {children}
    </button>
  );
}
