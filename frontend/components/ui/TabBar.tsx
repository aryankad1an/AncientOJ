"use client";

import type { ButtonHTMLAttributes, ComponentProps, CSSProperties, ReactNode } from "react";
import Link from "next/link";
import { Count } from "./Count";
import { Glyph } from "./Glyph";
import { Going } from "./Going";
import { useKeyboardUp } from "@/lib/keyboard";

/** The marks a tab can carry. */
const PATHS = {
  home: <path d="M2.5 7.5 8 2.5l5.5 5v6h-4v-4h-3v4h-4z" />,
  problems: <path d="M2.5 4h1.5M6.5 4h7M2.5 8h1.5M6.5 8h7M2.5 12h1.5M6.5 12h7" />,
  blog: <path d="M3.5 2.5h9v11h-9zM6 5.5h4M6 8h4M6 10.5h2" />,
  labs: <path d="M6.5 2.5v4l-4 7h11l-4-7v-4M5.5 2.5h5M4.5 10h7" />,
  // three rules, which cross while what they open is open
  more: <g className="tabbar__more"><path d="M2.5 4h11" /><path d="M2.5 8h11" /><path d="M2.5 12h11" /></g>,
} satisfies Record<string, ReactNode>;

export type TabIcon = keyof typeof PATHS;

export function TabGlyph({ icon, size = 20 }: { icon: TabIcon; size?: number }) {
  return <Glyph size={size} weight={1.2} strokeLinejoin="round">{PATHS[icon]}</Glyph>;
}

function Face({ icon, label }: { icon: TabIcon; label: string }) {
  return (
    <>
      <TabGlyph icon={icon} />
      <span>{label}</span>
    </>
  );
}

/**
 * The phone's bar of ways along the foot of the window. How much of the window
 * it takes is `--dock` (globals.css): whatever else keeps to the foot stands on
 * that. It gives the room back, and is gone, while the keyboard or the code
 * editor is up, and in a project, which has bars of its own.
 */
export function TabBar({ at, open = false, children }: {
  /** which tab you are in, counted from 0, or -1 in none of them */
  at: number;
  /** something in it is open, over the whole page */
  open?: boolean;
  children: ReactNode;
}) {
  const away = useKeyboardUp();
  return (
    <nav className="tabbar mono" aria-label="Sections" data-open={open || undefined} data-away={away || undefined}>
      <span className="tabbar__mark" data-none={at < 0 || undefined} style={{ "--at": Math.max(at, 0) } as CSSProperties} aria-hidden />
      {children}
    </nav>
  );
}

/** A tab that is a page. */
export function TabLink({ icon, label, on, ...link }: { icon: TabIcon; label: string; on: boolean } & Omit<ComponentProps<typeof Link>, "children">) {
  return (
    <Link {...link} className="tabbar__tab" data-on={on} aria-current={on ? "page" : undefined}>
      <Face icon={icon} label={label} />
      <Going />
    </Link>
  );
}

/** A tab that opens what the bar has no room for. */
export function TabButton({ icon, label, on, expanded, count = 0, ...button }: {
  icon: TabIcon;
  label: string;
  on: boolean;
  expanded: boolean;
  /** how many wait unread behind it */
  count?: number;
} & Omit<ButtonHTMLAttributes<HTMLButtonElement>, "children">) {
  return (
    <button {...button} type="button" className="tabbar__tab" data-on={on} aria-expanded={expanded} aria-label={count ? `${label}, ${count} unread` : label}>
      <Face icon={icon} label={label} />
      <Count n={count} label={(n) => `${n} unread`} />
    </button>
  );
}
