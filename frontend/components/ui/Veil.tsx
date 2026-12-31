import type { ReactNode } from "react";

/**
 * Lies over the box it is in, which shows blurred behind it, until what it
 * holds is answered. A press beside that is an answer too: go on without.
 * What is behind has to be made `inert` by whoever owns it.
 */
export function Veil({ children, onAway }: { children: ReactNode; onAway: () => void }) {
  return (
    <div className="veil">
      <div className="veil__away" aria-hidden onClick={onAway} />
      <div className="veil__in">{children}</div>
    </div>
  );
}
