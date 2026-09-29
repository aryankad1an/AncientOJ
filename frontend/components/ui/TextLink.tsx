import type { ReactNode } from "react";
import Link from "next/link";

/**
 * A link set in running text, underlined. Somewhere on this site is a client
 * navigation; anywhere else opens in a new tab, so a reader keeps their place.
 */
export function TextLink({
  href,
  children,
  className,
}: {
  href: string;
  children: ReactNode;
  className?: string;
}) {
  const cls = className ? `link-u ${className}` : "link-u";
  return href.startsWith("/") ? (
    <Link className={cls} href={href}>
      {children}
    </Link>
  ) : (
    <a className={cls} href={href} target="_blank" rel="noreferrer">
      {children}
    </a>
  );
}
