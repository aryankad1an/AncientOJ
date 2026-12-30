"use client";

import { useState, type ReactNode } from "react";
import { BarButton } from "./BarButton";
import { Menu, toOptions, type MenuOption, type MenuProps } from "./Menu";
import type { Why } from "./Tip";

/** One-line filter strip. Everything lives on a single row and wraps if it must. */
export function FilterBar({
  lead,
  children,
  onReset,
  end,
  fold = false,
  active = 0,
}: {
  /** the first of them, which stays in sight where the others fold */
  lead?: ReactNode;
  children: ReactNode;
  onReset?: () => void;
  /** pushed to the right, before the reset button if there is one */
  end?: ReactNode;
  /**
   * On a phone, fold the filters behind one button. For a long bar only: four
   * rows of filters pinned over a list left a phone a third of its screen.
   */
  fold?: boolean;
  /** how many filters are narrowing the list, said on the folded button */
  active?: number;
}) {
  const [open, setOpen] = useState(false);

  return (
    <div className="bar" data-fold={fold || undefined}>
      {lead}
      {fold ? (
        <>
          <span className="bar__more">
            <BarButton onClick={() => setOpen((o) => !o)} expanded={open}>
              filters{active > 0 ? ` · ${active}` : ""} {open ? "▴" : "▾"}
            </BarButton>
          </span>
          {/* everywhere else this box is not there at all, and the filters sit in
              the bar; reset clears filters, so it folds away with them and is
              ordered back to the end of the bar where they are not folded */}
          <div className="bar__filters" data-open={open || undefined}>
            {children}
            {onReset && (
              <span className="bar__reset">
                <BarButton onClick={onReset}>reset</BarButton>
              </span>
            )}
          </div>
        </>
      ) : (
        children
      )}
      {(end || (onReset && !fold)) && (
        <div className="bar__end">
          {end}
          {onReset && !fold && <BarButton onClick={onReset}>reset</BarButton>}
        </div>
      )}
    </div>
  );
}

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="bar__field">
      <span className="mono dim">{label}</span>
      {children}
    </div>
  );
}

/** A single on/off button. Stays down while on, and says so — the state never rests on the fill alone. */
export function ToggleChip({
  on,
  onChange,
  title,
  disabled,
  children,
}: {
  on: boolean;
  onChange: (v: boolean) => void;
  disabled?: Why;
  /** what turning it on or off does */
  title?: string;
  children: ReactNode;
}) {
  return (
    <BarButton on={on} pressed={on} title={title} disabled={disabled} focusable onClick={() => onChange(!on)}>
      {children}
    </BarButton>
  );
}

/** A labelled choice in the bar. Thin wrapper over `Menu`. */
export function SelectField({
  options,
  labels,
  meta,
  descs,
  ...rest
}: Omit<MenuProps, "options"> & {
  options: readonly string[];
  /** display text per option, where the value is an id rather than a word */
  labels?: Record<string, string>;
  /** right-hand note per option, e.g. how many entries an author has */
  meta?: Record<string, string>;
  /** a line under the option, where the name alone does not say what it does */
  descs?: Record<string, string>;
}) {
  const opts: MenuOption[] = toOptions(options, labels).map((o) => ({
    ...o,
    ...(meta?.[o.value] ? { meta: meta[o.value] } : null),
    ...(descs?.[o.value] ? { desc: descs[o.value] } : null),
  }));

  return <Menu {...rest} options={opts} />;
}

/** A search field in the bar. Escape clears it. */
export function SearchField({
  value,
  onChange,
  placeholder,
  label,
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  /** what is being searched, for assistive technology */
  label: string;
}) {
  return (
    <span className="bsearch">
      <input
        className="bsearch__in mono"
        type="search"
        value={value}
        aria-label={label}
        placeholder={placeholder}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Escape") onChange("");
        }}
      />
    </span>
  );
}
