/**
 * A small accent count beside a name: how many are waiting. Nothing shows at
 * none, and past 99 it says "99+". A changed number steps up into place, as a
 * vote's tally does.
 */
export function Count({ n, label }: { n: number; label: (n: number) => string }) {
  if (n <= 0) return null;
  const said = countText(n);
  return (
    <span key={said} className="count mono" aria-label={label(n)}>
      {said}
    </span>
  );
}

/** How a count is written: in full up to 99, "99+" past it. */
export const countText = (n: number) => (n > 99 ? "99+" : String(n));
