"use client";

import { useEffect, useRef } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Wordmark } from "./Logo";
import { ThemeToggle } from "./ThemeToggle";
import { Avatar } from "./ui/Avatar";
import { Count } from "./ui/Count";
import { Going } from "./ui/Going";
import { initialsOf, NAV } from "@/lib/content";
import { clearUnread, refreshUnread, useUnread } from "@/lib/inbox";
import { useMe } from "@/lib/session";
import { revealChosen } from "@/lib/strip";

/** How often a signed-in page asks what is unread. */
export const UNREAD_POLL = 60_000;

export function Masthead() {
  const path = usePathname();
  const on = (href: string) => (href === "/" ? path === "/" : path.startsWith(href));
  const strip = useRef<HTMLElement>(null);
  const me = useMe();

  /** signed out, the way to a profile is the way in; signed in, the inbox comes just before it, so the profile ends the row */
  const items = NAV.flatMap((n) =>
    n.href !== "/profile"
      ? [n]
      : me === null
        ? [{ href: "/signin", label: "Sign in" }]
        : me
          ? [{ href: "/inbox", label: "Inbox" }, n]
          : [n],
  );
  const unread = useUnread();
  const total = unread.alerts + unread.messages;
  const signedIn = Boolean(me);

  // what is unread: asked on arrival, on every page, when the tab comes back, and each minute
  useEffect(() => {
    if (!signedIn) return clearUnread();
    refreshUnread();
  }, [signedIn, path]);
  useEffect(() => {
    if (!signedIn) return;
    const back = () => !document.hidden && refreshUnread();
    const timer = setInterval(back, UNREAD_POLL);
    document.addEventListener("visibilitychange", back);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", back);
    };
  }, [signedIn]);

  const count = (href: string) =>
    href === "/inbox" && <Count n={total} label={(n) => `${n} unread`} />;
  /** what is yours sits apart from the sections: your inbox, and you or the way in */
  const mine = (href: string) => ["/inbox", "/profile", "/signin"].includes(href) || undefined;
  /** signed in, the profile link is you: your picture and your handle, as written */
  const label = (n: { href: string; label: string }) =>
    n.href === "/profile" && me ? (
      <span className="you">
        <span aria-hidden>
          <Avatar initials={initialsOf(me)} size={20} src={me.avatar} />
        </span>
        <span className="you__handle">{me.username}</span>
      </span>
    ) : (
      n.label
    );
  // the phone strip scrolls sideways; the section you are in is brought into it
  useEffect(() => revealChosen(strip.current, '[data-on="true"]'), [path]);

  return (
    <header className="mast">
      <div className="mast__in pad">
        <Link href="/" aria-label="AncientOJ — home">
          <Wordmark size={20} />
        </Link>

        <nav className="nav">
          {items.map((n) => (
            <Link
              key={n.href}
              href={n.href}
              className="nav__item mono"
              data-on={on(n.href)}
              data-mine={mine(n.href)}
              aria-label={n.href === "/profile" && me ? `Profile, ${me.username}` : undefined}
            >
              {label(n)}
              {count(n.href)}
              <Going />
            </Link>
          ))}
          <span className="nav__tgl">
            <ThemeToggle />
          </span>
        </nav>

        <span className="mob-only mast__tgl">
          <ThemeToggle />
        </span>
      </div>

      <nav ref={strip} className="mobnav mono">
        {items.map((n) => (
          <Link
            key={n.href}
            href={n.href}
            data-on={on(n.href)}
            data-mine={mine(n.href)}
            aria-label={n.href === "/profile" && me ? `Profile, ${me.username}` : undefined}
          >
            {label(n)}
            {count(n.href)}
            <Going />
          </Link>
        ))}
      </nav>
    </header>
  );
}
