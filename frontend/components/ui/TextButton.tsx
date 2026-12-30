"use client";

import type { ReactNode } from "react";
import { Sweep } from "./Sweep";
import { tip, type Why } from "./Tip";
import { usePress } from "./usePress";

/** A quiet verb in a line of text, where a boxed control would be too loud. */
export function TextButton({
  onClick,
  children,
  expanded,
  controls,
  accent = false,
  busy = false,
  disabled,
}: {
  /** one that hands back a promise is shown to be under way until that settles */
  onClick: () => unknown;
  children: ReactNode;
  /** set when the button opens something, so it reports that state */
  expanded?: boolean;
  /** the id of what it opens */
  controls?: string;
  /** it stands out among the quiet verbs beside it */
  accent?: boolean;
  /** what it does is under way, where that is known elsewhere */
  busy?: boolean;
  disabled?: Why;
}) {
  const { press, working, shown } = usePress(onClick, busy);
  return (
    <button
      type="button"
      className="txtbtn mono"
      onClick={press}
      aria-expanded={expanded}
      aria-controls={controls}
      data-accent={accent || undefined}
      data-busy={shown || undefined}
      aria-busy={working || undefined}
      disabled={Boolean(disabled)}
      {...tip(disabled)}
    >
      {children}
      {shown && <Sweep />}
    </button>
  );
}
