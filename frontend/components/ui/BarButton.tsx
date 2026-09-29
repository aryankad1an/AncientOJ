"use client";

import type { ReactNode } from "react";
import Link from "next/link";

/** Every bar control is one of these, so they share a height. Use it rather than rolling another button. */
export function BarButton({
  on = false,
  onClick,
  children,
  disabled = false,
  title,
  expanded,
  pressed,
}: {
  on?: boolean;
  onClick: () => void;
  children: ReactNode;
  disabled?: boolean;
  /** the shortcut, or why the button is unavailable */
  title?: string;
  /** set when the button opens something, so it reports that state */
  expanded?: boolean;
  /** set when the button stays down, so its state is not colour alone */
  pressed?: boolean;
}) {
  return (
    <div className="seg">
      <button
        type="button"
        data-on={on}
        data-open={expanded}
        aria-expanded={expanded}
        aria-pressed={pressed}
        onClick={onClick}
        disabled={disabled}
        title={title}
      >
        {children}
      </button>
    </div>
  );
}

/** The same control as an anchor, for when the action is "go somewhere". */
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

/** Joined buttons — one choice. */
export function Segmented<T extends string>({
  options,
  value,
  onChange,
}: {
  options: readonly T[];
  value: T;
  onChange: (v: T) => void;
}) {
  return (
    <div className="seg">
      {options.map((o) => (
        <button key={o} type="button" data-on={value === o} onClick={() => onChange(o)}>
          {o}
        </button>
      ))}
    </div>
  );
}
