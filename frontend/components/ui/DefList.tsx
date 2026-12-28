import { Fragment, type CSSProperties, type ReactNode } from "react";

/** Two column term/description list, used wherever facts are paired with labels. */
export function DefList({
  rows,
  termWidth = 190,
}: {
  rows: [ReactNode, ReactNode][];
  termWidth?: number;
}) {
  return (
    <div
      className="deflist mono"
      style={{ "--term": `${termWidth}px` } as CSSProperties}
    >
      {rows.map(([term, desc], i) => (
        <Fragment key={i}>
          <span className="dim">{term}</span>
          <span>{desc}</span>
        </Fragment>
      ))}
    </div>
  );
}
