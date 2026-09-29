"use client";

import { useEffect, useRef } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Wordmark } from "./Logo";
import { ThemeToggle } from "./ThemeToggle";
import { NAV } from "@/lib/content";
import { revealChosen } from "@/lib/strip";

export function Masthead() {
  const path = usePathname();
  const on = (href: string) => (href === "/" ? path === "/" : path.startsWith(href));
  const strip = useRef<HTMLElement>(null);

  // the phone strip scrolls sideways; the section you are in is brought into it
  useEffect(() => revealChosen(strip.current, '[data-on="true"]'), [path]);

  return (
    <header className="mast">
      <div className="mast__in pad">
        <Link href="/" aria-label="AncientOJ — home">
          <Wordmark size={20} />
        </Link>

        <nav className="nav">
          {NAV.map((n) => (
            <Link key={n.href} href={n.href} className="nav__item mono" data-on={on(n.href)}>
              {n.label}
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
        {NAV.map((n) => (
          <Link key={n.href} href={n.href} data-on={on(n.href)}>
            {n.label}
          </Link>
        ))}
      </nav>
    </header>
  );
}
