import type { ReactNode } from "react";

export type Stat = { label: string; value: ReactNode; note?: string };

/** A row of counters: the number leads, the label sits under it. */
export function Stats({ items }: { items: Stat[] }) {
  return (
    <div className="stats">
      {items.map((s) => (
        <div className="stats__cell" key={s.label}>
          <span className="stats__n">{s.value}</span>
          <span className="mono dim">{s.label}</span>
          {s.note && <span className="mono dim stats__note">{s.note}</span>}
        </div>
      ))}
    </div>
  );
}
