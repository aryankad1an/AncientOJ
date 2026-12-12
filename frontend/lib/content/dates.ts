/** Dates as the data stores them — a day, or a moment to the second — and as a reader is told them. */

/** A stored date, `2026-09-02`, or a moment, `2026-09-02T14:30:00Z`, as a Date. */
const when = (iso: string) => new Date(iso.length === 10 ? `${iso}T00:00:00Z` : iso);

/** Today, as the data stores a day: `2026-09-28`. */
export const today = () => new Date().toISOString().slice(0, 10);

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/**
 * A date as a reader sees it: `24 Sep 2026`. Spelled out here rather than by
 * `toLocaleDateString`: Node says "Sept" where Safari says "Sep", and text that
 * differs between server and browser fails hydration.
 */
export const fmt = (iso: string) => {
  const d = when(iso);
  return `${String(d.getUTCDate()).padStart(2, "0")} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
};

/**
 * How long ago, as a reader says it. A moment reads "just now", "12 minutes
 * ago", "3 hours ago"; past a day, or for a plain date, it is "today",
 * "yesterday", "4 days ago", and after a month the date itself.
 */
export function ago(iso: string, now = new Date()) {
  const then = when(iso);
  if (iso.length > 10) {
    const minutes = Math.floor((now.getTime() - then.getTime()) / 60000);
    if (minutes < 1) return "just now";
    if (minutes < 60) return minutes === 1 ? "a minute ago" : `${minutes} minutes ago`;
    const hours = Math.floor(minutes / 60);
    if (hours < 24) return hours === 1 ? "an hour ago" : `${hours} hours ago`;
  }
  const days = Math.floor(
    (Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()) -
      Date.UTC(then.getUTCFullYear(), then.getUTCMonth(), then.getUTCDate())) /
      86400000,
  );
  if (days <= 0) return "today";
  if (days === 1) return "yesterday";
  if (days < 30) return `${days} days ago`;
  return fmt(iso);
}
