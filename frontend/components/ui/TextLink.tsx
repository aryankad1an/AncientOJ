import type { MouseEvent, ReactNode } from "react";
import Link from "next/link";

/**
 * A link set in running text, underlined. Somewhere on this site is a client
 * navigation; anywhere else opens in a new tab, so a reader keeps their place.
 */
export function TextLink({
  href,
  onFollow,
  children,
}: {
  href: string;
  /** told of a press that would open another site, by any button that opens one */
  onFollow?: (e: MouseEvent) => void;
  children: ReactNode;
}) {
  return href.startsWith("/") ? (
    <Link className="link-u" href={href}>
      {children}
    </Link>
  ) : (
    <a className="link-u" href={href} target="_blank" rel="noreferrer"
      onClick={onFollow} onAuxClick={onFollow && ((e) => e.button === 1 && onFollow(e))}>
      {children}
    </a>
  );
}
