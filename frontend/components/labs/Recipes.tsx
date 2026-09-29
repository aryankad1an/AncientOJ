"use client";

import type { Recipe } from "@/lib/labs";

/** The rows of a reference table: what you want, and how it is written. */
export function Recipes({ rows }: { rows: Recipe[] }) {
  return (
    <dl className="gd__rows">
      {rows.map((r) => (
        <div key={r.what} className="gd__row">
          <dt className="mono dim plain">{r.what}</dt>
          <dd className="gd__how">
            <code>{r.how}</code>
          </dd>
        </div>
      ))}
    </dl>
  );
}

/** A reference table, standing open beside what it describes. */
export function Spec({ label, rows }: { label: string; rows: Recipe[] }) {
  return (
    <section className="gd" aria-label={label}>
      <header className="gd__head">
        <span className="mono">{label}</span>
      </header>
      <Recipes rows={rows} />
    </section>
  );
}
