"use client";

import type { ReactNode } from "react";

export type Dir = "asc" | "desc";

/** Column header that sorts. A button, not a columnheader, so it announces as a control. */
export function SortHeader<K extends string>({
  id,
  label,
  active,
  dir,
  onSort,
  align = "left",
  children,
}: {
  id: K;
  /** spoken name, e.g. "accepted" */
  label: string;
  active: K;
  dir: Dir;
  onSort: (id: K) => void;
  align?: "left" | "right";
  children: ReactNode;
}) {
  const on = active === id;
  return (
    <button
      className="sorth mono"
      type="button"
      data-on={on || undefined}
      aria-pressed={on}
      aria-label={
        on
          ? `Sorted by ${label}, ${dir === "asc" ? "ascending" : "descending"}. Reverse`
          : `Sort by ${label}`
      }
      data-align={align}
      onClick={() => onSort(id)}
    >
      <span aria-hidden>{children}</span>
      {/* the direction is on the element, so reversing the sort re-runs its mark */}
      <span className="sorth__dir" data-dir={on ? dir : undefined} aria-hidden>
        {on ? (dir === "asc" ? "↑" : "↓") : "↕"}
      </span>
    </button>
  );
}
