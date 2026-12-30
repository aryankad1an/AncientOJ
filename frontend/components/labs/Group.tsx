import type { ReactNode } from "react";

/** A heading and the rows under it, inside a tab. */
export function Group({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <section className="grp" aria-label={label}>
      <header className="grp__head">
        <h3 className="mono grp__h">{label}</h3>
      </header>
      {children}
    </section>
  );
}
