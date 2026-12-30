import type { ReactNode } from "react";
import { Lap } from "./Lap";
import { tip, type Why } from "./Tip";
import { usePress } from "./usePress";

/**
 * One narrow line along the bottom of a section: how all of it stands, and what
 * is done to all of it. It keeps to the foot of the window while the section scrolls.
 */
export function StatusBar({ label, says, children, end }: {
  label: string;
  says: ReactNode;
  /** a way on from what it says */
  children?: ReactNode;
  /** the one thing done from here, as tall as the line */
  end?: ReactNode;
}) {
  return (
    <div className="stbar mono" role="group" aria-label={label}>
      <span className="stbar__says">{says}</span>
      {children}
      {end && <span className="stbar__end">{end}</span>}
    </div>
  );
}

/** What is done to all of it, set as the line's own words are: a cell at its end, with a mark that says it runs something. */
export function StatusAction({ children, onClick, disabled, busy = false }: {
  children: ReactNode;
  onClick: () => unknown;
  /** or why it cannot be done now */
  disabled?: Why;
  /** it is under way */
  busy?: boolean;
}) {
  const { press, working, shown } = usePress(onClick, busy);
  return (
    <button type="button" className="stbar__act" onClick={press} disabled={Boolean(disabled)}
      data-busy={shown || undefined} aria-busy={working || undefined} {...tip(disabled)}>
      <svg viewBox="0 0 8 10" aria-hidden><path d="M0 0L8 5L0 10Z" /></svg>
      {children}
      {shown && <Lap />}
    </button>
  );
}
