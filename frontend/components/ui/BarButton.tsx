"use client";

import { useState, type ReactNode } from "react";
import Link from "next/link";
import { spot } from "./Spot";
import { tip, type Why } from "./Tip";
import { Lap, LinkLap } from "./Lap";
import { usePress } from "./usePress";
import { useSlide } from "./useSlide";

/** Every bar control is one of these, so they share a height. Use it rather than rolling another button. */
export function BarButton({
  on = false,
  accent = false,
  busy = false,
  onClick,
  children,
  disabled,
  title,
  label,
  hush = false,
  expanded,
  pressed,
  submit = false,
  focusable = false,
}: {
  on?: boolean;
  /** lightly marked, with a light that crosses it, for one worth noticing beside others that are filled */
  accent?: boolean;
  /** what it does is under way; one whose `onClick` hands back a promise knows that by itself */
  busy?: boolean;
  onClick?: () => unknown;
  children: ReactNode;
  disabled?: Why;
  /** what it does, or its shortcut: said when it is pointed at, unless `disabled` says why it cannot be used */
  title?: string;
  /** its name, for one that shows a mark in place of a word */
  label?: string;
  /** says nothing when pointed at, for one whose word is plain where it stands; a screen reader is still told why it cannot be used */
  hush?: boolean;
  /** set when the button opens something, so it reports that state */
  expanded?: boolean;
  /** set when the button stays down, so its state is not colour alone */
  pressed?: boolean;
  /** sends the form it is in */
  submit?: boolean;
  /** a disabled button takes no focus; this lets the box around it, so a keyboard can ask why too */
  focusable?: boolean;
}) {
  const { press, working, shown } = usePress(onClick, busy);
  const says = hush ? { "aria-description": disabled || undefined } : tip(disabled || title);
  return (
    <div className="seg" {...(focusable && disabled ? { tabIndex: 0, ...says } : null)}>
      <button
        type={submit ? "submit" : "button"}
        // under way it lets its fill go, so the signal stands out on any of them
        data-on={on && !shown}
        data-accent={(accent && !shown) || undefined}
        data-busy={shown || undefined}
        aria-busy={working || undefined}
        data-open={expanded}
        aria-label={label}
        aria-expanded={expanded}
        aria-pressed={pressed}
        onClick={press}
        disabled={Boolean(disabled)}
        {...says}
      >
        {children}
        {shown && <Lap />}
      </button>
    </div>
  );
}

/** The same control as an anchor, for when the action is "go somewhere". */
export function BarLink({
  href,
  children,
  on = false,
  prefetch,
  newTab = false,
}: {
  href: string;
  children: ReactNode;
  on?: boolean;
  prefetch?: boolean;
  newTab?: boolean;
}) {
  return (
    <div className="seg">
      <Link href={href} data-on={on} prefetch={newTab ? false : prefetch}
        target={newTab ? "_blank" : undefined} rel={newTab ? "noopener noreferrer" : undefined}>
        {children}
        <LinkLap />
      </Link>
    </div>
  );
}

/**
 * Joined buttons — one choice. With `href`, each choice is a link instead: for
 * choices that are pages of their own, so back, forward and a new tab still work.
 */
export function Segmented<T extends string>({
  options,
  value,
  onChange,
  href,
  label = (o) => o,
  disabled,
  spots,
}: {
  options: readonly T[];
  /** null while none is chosen yet */
  value: T | null;
  onChange?: (v: T) => void;
  href?: (v: T) => string;
  /** what a choice says, when it says more than its name */
  label?: (v: T) => ReactNode;
  /** why the choice cannot be changed; the one that stands is still marked */
  disabled?: Why;
  /** choices that a tip is about, each by its place's name; the one that stands needs no pointing at */
  spots?: Partial<Record<T, string | false>>;
}) {
  // a link's page takes a moment to come; the fill moves to it at once, as a button's does
  const [picked, setPicked] = useState<T | null>(null);
  const [was, setWas] = useState(value);
  if (was !== value) {
    setWas(value);
    setPicked(null);
  }
  const on = picked ?? value;
  const { box, bar } = useSlide();

  return (
    <div className="seg seg--one" ref={box}>
      {options.map((o) =>
        href ? (
          <Link
            key={o}
            href={href(o)}
            data-on={on === o}
            {...spot(value !== o && spots?.[o])}
            aria-current={value === o ? "page" : undefined}
            onClick={(e) => {
              if (!(e.metaKey || e.ctrlKey || e.shiftKey || e.altKey)) setPicked(o);
            }}
          >
            {label(o)}
            <LinkLap />
          </Link>
        ) : (
          <button key={o} type="button" data-on={value === o} aria-pressed={value === o} onClick={() => onChange?.(o)}
            disabled={Boolean(disabled)} {...tip(disabled)} {...spot(value !== o && spots?.[o])}>
            {label(o)}
          </button>
        ),
      )}
      <i className="seg__bar" ref={bar} aria-hidden />
    </div>
  );
}
