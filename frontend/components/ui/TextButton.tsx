"use client";

import type { ReactNode } from "react";
import { tip, type Why } from "./Tip";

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
  disabled?: Why;
}) {
  return (
    <button
      type="button"
      className="txtbtn mono"
      onClick={onClick}
      aria-expanded={expanded}
      aria-controls={controls}
      disabled={Boolean(disabled)}
      {...tip(disabled)}
    >
      {children}
    </button>
  );
}
