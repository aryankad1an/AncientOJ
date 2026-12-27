import type { ReactNode } from "react";
import Link from "next/link";

type Target = { href: string } | { onClick: () => void };

/**
 * A step through the site: back up a level (`←`, the default), or on to the
 * next thing (`→`). An address where there is one; a button where the level
 * is only state, as a Labs project is. It leans the way it goes on hover.
 */
export function BackLink({
  children,
  dir = "back",
  arrow = true,
  ...to
}: Target & {
  children: ReactNode;
  dir?: "back" | "on";
  /** off for a breadcrumb that is a level, not a direction */
  arrow?: boolean;
}) {
  const label = !arrow ? children : dir === "back" ? <>← <span className="backlink__to">{children}</span></> : <>{children} →</>;
  const common = { className: "mono dim backlink", "data-dir": dir === "on" ? "on" : undefined };
  return "href" in to ? (
    <Link {...common} href={to.href}>
      {label}
    </Link>
  ) : (
    <button type="button" {...common} onClick={to.onClick}>
      {label}
    </button>
  );
}

/** Pinned under the masthead, so a section's own controls stay in reach down a long page. */
export function SubBar({ children }: { children: ReactNode }) {
  return <div className="subbar">{children}</div>;
}

/**
 * A page's header strip: the way back, what this page is, and its actions at
 * the end. The same bar the filter strips use, pinned.
 */
export function PageBar({
  back,
  children,
  end,
}: {
  back: Target & { label: string };
  children?: ReactNode;
  end?: ReactNode;
}) {
  const { label, ...to } = back;
  return (
    <SubBar>
      <div className="bar">
        <BackLink {...to}>{label}</BackLink>
        {children}
        {end && <span className="bar__end">{end}</span>}
      </div>
    </SubBar>
  );
}
