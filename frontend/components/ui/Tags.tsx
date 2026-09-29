/** Tags read as one quiet, comma-separated line — no boxes, no column. */
export function Tags({ items }: { items: string[] }) {
  return <span className="mono tags">{items.join(", ")}</span>;
}
