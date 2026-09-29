import type { ReactNode } from "react";

/** Full width band naming the block beneath it. */
export function SectionBar({
  label,
  meta,
  actions,
}: {
  label: string;
  meta?: ReactNode;
  /** a control that belongs to the whole block beneath the band */
  actions?: ReactNode;
}) {
  return (
    <div className="sbar">
      <span className="mono">{label}</span>
      {meta && <span className="mono dim sbar__meta">{meta}</span>}
      {actions && <span className="sbar__acts">{actions}</span>}
    </div>
  );
}

/** Padded container for anything that is not a list of rows. */
export function Block({ children }: { children: ReactNode }) {
  return <div className="block">{children}</div>;
}
