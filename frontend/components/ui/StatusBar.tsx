import type { ReactNode } from "react";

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
