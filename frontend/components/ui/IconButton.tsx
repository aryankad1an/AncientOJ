"use client";

import type { ReactNode } from "react";
import { tip, type Why } from "./Tip";

/** The marks an `IconButton` can carry, on the editor's 16px grid. */
const PATHS = {
  duplicate: <path d="M5.5 5.5h8v8h-8zM10.5 5.5v-3h-8v8h3" />,
  delete: <path d="M2.5 4.5h11M6 4.5v-2h4v2M4 4.5l.6 9h6.8l.6-9M6.75 7v4M9.25 7v4" />,
} satisfies Record<string, ReactNode>;

export type Icon = keyof typeof PATHS;

/** A verb as a mark, for a row that has no room for the word. Its label says it to everyone else. */
export function IconButton({ icon, label, onClick, disabled, expanded }: {
  icon: Icon;
  /** what it does and to what, e.g. "Delete test 2" */
  label: string;
  onClick: () => void;
  disabled?: Why;
  /** set when the button opens something, so it reports that state */
  expanded?: boolean;
}) {
  return (
    <button type="button" className="icnbtn" aria-label={label} aria-expanded={expanded}
      onClick={onClick} disabled={Boolean(disabled)} {...tip(disabled || label, !disabled)}>
      <svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.3"
        strokeLinejoin="round" aria-hidden>
        {PATHS[icon]}
      </svg>
    </button>
  );
}
