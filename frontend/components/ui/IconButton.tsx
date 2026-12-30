"use client";

import type { ReactNode } from "react";
import { Count } from "./Count";
import { Lap } from "./Lap";
import { tip, type Why } from "./Tip";
import { usePress } from "./usePress";

/** The marks an `IconButton` can carry, on the editor's 16px grid. */
const PATHS = {
  duplicate: <path d="M5.5 5.5h8v8h-8zM10.5 5.5v-3h-8v8h3" />,
  delete: <path d="M2.5 4.5h11M6 4.5v-2h4v2M4 4.5l.6 9h6.8l.6-9M6.75 7v4M9.25 7v4" />,
  error: <path d="M5.5 2.5h5l3 3v5l-3 3h-5l-3-3v-5zM8 5v3.5M8 10.6v.6" />,
  // three rules, which cross while what they open is open
  menu: <g className="icn__menu"><path d="M2 4h12" /><path d="M2 8h12" /><path d="M2 12h12" /></g>,
  warning: <path d="M8 2.5 14 13.5H2zM8 6.5v3.25M8 11.25v.75" />,
} satisfies Record<string, ReactNode>;

export type Icon = keyof typeof PATHS;

/** A verb as a mark, for a row that has no room for the word. Its label says it to everyone else. */
export function IconButton({ icon, label, onClick, disabled, expanded, count = 0, quiet = false, busy = false }: {
  icon: Icon;
  /** what it does and to what, e.g. "Delete test 2" */
  label: string;
  /** one that hands back a promise is shown to be under way until that settles */
  onClick: () => unknown;
  disabled?: Why;
  /** set when the button opens something, so it reports that state */
  expanded?: boolean;
  /** how many things are behind it: said beside the mark, which is lit while there are any. Its label says it too */
  count?: number;
  /** what is behind it can wait, so neither the mark nor its count is lit */
  quiet?: boolean;
  /** what it does is under way, where that is known elsewhere */
  busy?: boolean;
}) {
  const { press, working, shown } = usePress(onClick, busy);
  return (
    <button type="button" className="icnbtn" aria-label={label} aria-expanded={expanded} data-lit={(count > 0 && !quiet) || undefined} data-quiet={quiet || undefined}
      data-busy={shown || undefined} aria-busy={working || undefined} onClick={press} disabled={Boolean(disabled)} {...tip(disabled || label, !disabled)}>
      <svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.3"
        strokeLinejoin="round" aria-hidden>
        {PATHS[icon]}
      </svg>
      <Count n={count} label={() => label} />
      {shown && <Lap />}
    </button>
  );
}
