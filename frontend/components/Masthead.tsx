"use client";

import { Suspense, useEffect, useState, type ComponentProps, type MouseEvent } from "react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { Wordmark } from "./Logo";
import { ThemeToggle } from "./ThemeToggle";
import { Count } from "./ui/Count";
import { Going } from "./ui/Going";
import { Popover } from "./ui/Popover";
import { spot } from "./ui/Spot";
import { TabBar, TabButton, TabLink, type TabIcon } from "./ui/TabBar";
import { NAV } from "@/lib/content";
import { helpAbout } from "@/lib/helplinks";
import { clearUnread, refreshUnread, useUnread } from "@/lib/inbox";
import { useMe } from "@/lib/session";

/** How often a signed-in page asks what is unread. */
export const UNREAD_POLL = 60_000;

/** The ways a phone has a tab for, in the bar's order. The rest are under its last one, More. */
const TABS: { href: string; label: string; icon: TabIcon }[] = [
  { href: "/", label: "Home", icon: "home" },
  { href: "/problemset", label: "Problems", icon: "problems" },
  { href: "/blog", label: "Blog", icon: "blog" },
  { href: "/labs", label: "Labs", icon: "labs" },
];

/** Only under More: a wider window has the footer for it. */
const INFO = { href: "/info", label: "Info" };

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

  // what More opens stays until the page it leads to is there
  const [open, setOpen] = useState(false);
  const [was, setWas] = useState(path);
  if (was !== path) {
    setWas(path);
    setOpen(false);
  }

  /** the way to where you are already brings no other page, so nothing else would close what More opened */
  const stay = (e: MouseEvent<HTMLAnchorElement>) => e.currentTarget.pathname === path && setOpen(false);

  const ways = (some: typeof items, className?: string) =>
    some.map((n) => (
      <Way
        key={n.href}
        href={n.href}
        className={className}
        data-on={on(n.href)}
        data-mine={mine(n.href)}
        {...at(n.href)}
        aria-current={on(n.href) ? "page" : undefined}
        aria-label={n.href === "/profile" && me ? `Profile, ${me.username}` : undefined}
        onClick={stay}
      >
        {label(n)}
        {count(n.href)}
        <Going />
      </Way>
    ));

  const others = items.filter((n) => !TABS.some((t) => t.href === n.href));
  const rest = [...others.filter((n) => !mine(n.href)), INFO, ...others.filter((n) => mine(n.href))];
  const under = rest.some((n) => on(n.href));

  return (
    <>
      <header className="mast">
        <div className="mast__in pad">
          <Link href="/" aria-label="AncientOJ — home" {...spot("home")}>
            <Wordmark size={20} />
          </Link>

          <nav className="nav">
            {ways(items, "nav__item mono")}
            <span className="nav__tgl" {...spot("theme")}>
              <ThemeToggle />
            </span>
          </nav>

          <span className="mast__phone" {...spot("theme")}>
            <ThemeToggle />
          </span>
        </div>
      </header>

      <TabBar at={under ? TABS.length : TABS.findIndex((t) => on(t.href))} open={open}>
        {TABS.map((t) => (
          <TabLink key={t.href} {...t} on={on(t.href)} onClick={stay} />
        ))}
        <Popover
          align="end"
          open={open}
          onOpen={setOpen}
          trigger={({ open, toggle }) => (
            <TabButton icon="more" label="More" on={under} expanded={open} count={total} onClick={toggle} {...spot("nav-more")} />
          )}
        >
          {() => <div className="mobnav mono">{ways(rest)}</div>}
        </Popover>
      </TabBar>
    </>
  );
}
