"use client";

import { useState, type ReactNode } from "react";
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
  submit = false,
}: {
  on?: boolean;
  onClick?: () => void;
  children: ReactNode;
  disabled?: boolean;
  /** the shortcut, or why the button is unavailable */
  title?: string;
  /** set when the button opens something, so it reports that state */
  expanded?: boolean;
  /** set when the button stays down, so its state is not colour alone */
  pressed?: boolean;
  /** sends the form it is in */
  submit?: boolean;
}) {
  return (
    <div className="seg">
      <button
        type={submit ? "submit" : "button"}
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

/** The same control as an anchor, for when the action is "go somewhere", or, with `download`, "save this file". */
export function BarLink({
  href,
  children,
  on = false,
  download = false,
}: {
  href: string;
  children: ReactNode;
  on?: boolean;
  /** a file the server sends as an attachment, saved rather than opened */
  download?: boolean;
}) {
  return (
    <div className="seg">
      {download ? (
        <a href={href} download data-on={on}>
          {children}
        </a>
      ) : (
        <Link href={href} data-on={on}>
          {children}
        </Link>
      )}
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
}: {
  options: readonly T[];
  value: T;
  onChange?: (v: T) => void;
  href?: (v: T) => string;
  /** what a choice says, when it says more than its name */
  label?: (v: T) => ReactNode;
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
    <div className="seg">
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
          <button key={o} type="button" data-on={value === o} aria-pressed={value === o} onClick={() => onChange?.(o)}>
            {label(o)}
          </button>
        ),
      )}
    </div>
  );
}
