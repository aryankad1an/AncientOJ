import type { ReactNode } from "react";
import { tip, type Why } from "./Tip";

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

/** What is done to all of it, set as the line's own words are: a cell at its end, with a mark that says it runs. */
export function StatusAction({ children, onClick, disabled, busy = false }: {
  children: ReactNode;
  onClick: () => void;
  /** or why it cannot be done now */
  disabled?: Why;
  /** it is under way */
  busy?: boolean;
}) {
  return (
    <button type="button" className="stbar__act" onClick={onClick} disabled={Boolean(disabled)} data-busy={busy || undefined} {...tip(disabled)}>
      <svg viewBox="0 0 8 10" aria-hidden><path d="M0 0L8 5L0 10Z" /></svg>
      {children}
    </button>
  );
}
