import type { ReactNode } from "react";
import { Sweep } from "./Sweep";

/**
 * Something being worked out again. What is inside keeps its place and stays
 * readable, and a signal runs along its top edge until the new version is in.
 */
export function Busy({ on, label, children }: { on: boolean; label: string; children: ReactNode }) {
  return (
    <div className="busy" data-on={on || undefined} aria-busy={on || undefined}>
      <Sweep on={on} />
      {children}
      <span className="sr-only" role="status">
        {on ? label : ""}
      </span>
    </div>
  );
}
