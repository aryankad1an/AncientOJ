import type { ReactNode } from "react";
import Link from "next/link";

/**
 * A link set in running text, underlined. Somewhere on this site is a client
 * navigation; anywhere else opens in a new tab, so a reader keeps their place.
 */
export function TextLink({
  href,
  children,
}: {
  href: string;
  children: ReactNode;
}) {
  return href.startsWith("/") ? (
    <Link className="link-u" href={href}>
      {children}
    </Link>
  ) : (
    <a className="link-u" href={href} target="_blank" rel="noreferrer">
      {children}
    </a>
  );
}
