"use client";

import { useState, type ReactNode } from "react";
import Link from "next/link";
import { spot } from "./Spot";
import { tip, type Why } from "./Tip";

/** Every bar control is one of these, so they share a height. Use it rather than rolling another button. */
export function BarButton({
  on = false,
  onClick,
  children,
  disabled,
  title,
  expanded,
  pressed,
  submit = false,
  focusable = false,
}: {
  on?: boolean;
  onClick?: () => void;
  children: ReactNode;
  disabled?: Why;
  /** what it does, or its shortcut: said when it is pointed at, unless `disabled` says why it cannot be used */
  title?: string;
  /** set when the button opens something, so it reports that state */
  expanded?: boolean;
  /** set when the button stays down, so its state is not colour alone */
  pressed?: boolean;
  /** sends the form it is in */
  submit?: boolean;
  /** a disabled button takes no focus; this lets the box around it, so a keyboard can ask why too */
  focusable?: boolean;
}) {
  const says = tip(disabled || title);
  return (
    <div className="seg" {...(focusable && disabled ? { tabIndex: 0, ...says } : null)}>
      <button
        type={submit ? "submit" : "button"}
        data-on={on}
        data-open={expanded}
        aria-expanded={expanded}
        aria-pressed={pressed}
        onClick={onClick}
        disabled={Boolean(disabled)}
        {...says}
      >
        {children}
      </button>
    </div>
  );
}

/** The same control as an anchor, for when the action is "go somewhere", or, with `download`, "save this file". */
export function BarLink({
  href,
  children,
  on = false,
}: {
  href: string;
  children: ReactNode;
  on?: boolean;
}) {
  return (
    <div className="seg">
      <Link href={href} data-on={on}>
        {children}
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
  at,
}: {
  options: readonly T[];
  value: T;
  onChange?: (v: T) => void;
  href?: (v: T) => string;
  /** what a choice says, when it says more than its name */
  label?: (v: T) => ReactNode;
  /** why the choice cannot be changed; the one that stands is still marked */
  disabled?: Why;
  /** the place a tip knows it by */
  at?: string;
}) {
  // a link's page takes a moment to come; the fill moves to it at once, as a button's does
  const [picked, setPicked] = useState<T | null>(null);
  const [was, setWas] = useState(value);
  if (was !== value) {
    setWas(value);
    setPicked(null);
  }
  const on = picked ?? value;

  return (
    <div className="seg" {...spot(at)}>
      {options.map((o) =>
        href ? (
          <Link
            key={o}
            href={href(o)}
            data-on={on === o}
            aria-current={value === o ? "page" : undefined}
            onClick={(e) => {
              if (!(e.metaKey || e.ctrlKey || e.shiftKey || e.altKey)) setPicked(o);
            }}
          >
            {label(o)}
          </Link>
        ) : (
          <button key={o} type="button" data-on={value === o} aria-pressed={value === o} onClick={() => onChange?.(o)}
            disabled={Boolean(disabled)} {...tip(disabled)}>
            {label(o)}
          </button>
        ),
      )}
    </div>
  );
}
