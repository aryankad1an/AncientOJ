import type { ReactNode } from "react";

/**
 * Marks the place a tip in `data/tips.json` is about: spread on an element, or
 * `Spot` around a control, which takes no part in the layout. A place that is
 * not everybody's is marked only for whoever can use it, and so is its tip.
 */
export const spot = (name: string | false | undefined) => (name ? { "data-spot": name } : {});

export function Spot({ name, children }: { name: string | false; children: ReactNode }) {
  return name ? <span className="spot" data-spot={name}>{children}</span> : children;
}
