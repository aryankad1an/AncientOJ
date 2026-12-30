"use client";

import { Suspense, useEffect, useRef, type ComponentProps } from "react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { Wordmark } from "./Logo";
import { ThemeToggle } from "./ThemeToggle";
import { Count } from "./ui/Count";
import { Going } from "./ui/Going";
import { spot } from "./ui/Spot";
import { NAV } from "@/lib/content";
import { helpAbout } from "@/lib/help";
import { clearUnread, refreshUnread, useUnread } from "@/lib/inbox";
import { useMe } from "@/lib/session";
import { revealChosen } from "@/lib/strip";

/** How often a signed-in page asks what is unread. */
export const UNREAD_POLL = 60_000;

/** The way to Help opens it at what the page it is on is about. */
function HelpLink(props: ComponentProps<typeof Link>) {
  return <Link {...props} href={helpAbout(usePathname(), useSearchParams())} />;
}

/** One way in the masthead. The address's query is not known while a page is made ahead of time, so Help waits for it. */
function Way(props: ComponentProps<typeof Link>) {
  if (props.href !== "/help") return <Link {...props} />;
  return (
    <Suspense fallback={<Link {...props} />}>
      <HelpLink {...props} />
    </Suspense>
  );
}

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
  const total = unread.alerts + unread.messages + unread.approvals;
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
  /** what a tip can be about: the way to somewhere, while not there */
  const at = (href: string) => spot(!on(href) && (href === "/inbox" ? "nav-inbox" : href === "/help" && "nav-help"));
  /** signed in, the profile link is you: your handle, as written */
  const label = (n: { href: string; label: string }) =>
    n.href === "/profile" && me ? <span className="you">{me.username}</span> : n.label;
  // the phone strip scrolls sideways; the section you are in is brought into it,
  // and again once who you are is known, since your inbox and handle widen the strip
  useEffect(() => revealChosen(strip.current, '[data-on="true"]'), [path, me, total]);

  return (
    <header className="mast">
      <div className="mast__in pad">
        <Link href="/" aria-label="AncientOJ — home" {...spot("home")}>
          <Wordmark size={20} />
        </Link>

        <nav className="nav">
          {items.map((n) => (
            <Way
              key={n.href}
              href={n.href}
              className="nav__item mono"
              data-on={on(n.href)}
              data-mine={mine(n.href)}
              {...at(n.href)}
              aria-label={n.href === "/profile" && me ? `Profile, ${me.username}` : undefined}
            >
              {label(n)}
              {count(n.href)}
              <Going />
            </Way>
          ))}
          <span className="nav__tgl" {...spot("theme")}>
            <ThemeToggle />
          </span>
        </nav>

        <span className="mob-only mast__tgl" {...spot("theme")}>
          <ThemeToggle />
        </span>
      </div>

      <nav ref={strip} className="mobnav mono">
        {items.map((n) => (
          <Way
            key={n.href}
            href={n.href}
            data-on={on(n.href)}
            data-mine={mine(n.href)}
            {...at(n.href)}
            aria-label={n.href === "/profile" && me ? `Profile, ${me.username}` : undefined}
          >
            {label(n)}
            {count(n.href)}
            <Going />
          </Way>
        ))}
      </nav>
    </header>
  );
}
