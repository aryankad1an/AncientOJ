import type { ReactNode } from "react";

/**
 * The one expand/collapse. A grid track goes 0fr -> 1fr, so the open height is
 * the content's own with nothing measured. Closed content stays mounted — a
 * draft in a folded panel must survive the fold — and is made `inert`.
 */
export function Disclosure({
  open,
  children,
}: {
  open: boolean;
  children: ReactNode;
}) {
  return (
    <div
      className="disc"
      data-open={open || undefined}
      aria-hidden={!open}
      inert={!open}
    >
      <div className="disc__in">{children}</div>
    </div>
  );
}
