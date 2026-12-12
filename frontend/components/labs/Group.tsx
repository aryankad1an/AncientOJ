// TBD in other phases: Labs. No page uses this yet; it is kept for when the section is built.
import type { ReactNode } from "react";

/** A heading and the rows under it, inside a tab. */
export function Group({
  label,
  note,
  count,
  children,
}: {
  label: string;
  note?: string;
  count?: number;
  children: ReactNode;
}) {
  return (
    <section className="grp" aria-label={label}>
      <header className="grp__head">
        <h3 className="mono grp__h">{label}</h3>
        {count !== undefined && <span className="mono dim grp__n">{count}</span>}
        {note && <p className="mono dim plain grp__note">{note}</p>}
      </header>
      {children}
    </section>
  );
}
