import Link from "next/link";

type Way = { href: string; label: string };

/** At the end of a page that is one of several to read: the one before it, and the one after. */
export function Onward({ label, prev, next }: {
  /** what the pages are, for assistive technology */
  label: string;
  prev?: Way;
  next?: Way;
}) {
  const way = (to: Way | undefined, which: "previous" | "next") =>
    to && (
      <Link className="onward__to" href={to.href} data-which={which}>
        <span className="mono dim">{which === "next" ? "next →" : "← previous"}</span>
        <span className="onward__name">{to.label}</span>
      </Link>
    );
  return (
    <nav className="onward" aria-label={label}>
      {way(prev, "previous")}
      {way(next, "next")}
    </nav>
  );
}
