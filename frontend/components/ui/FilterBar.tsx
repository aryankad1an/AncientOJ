"use client";

import { useState, type ReactNode } from "react";
import { useUrlState } from "@/lib/urlstate";
import { BarButton, Segmented } from "./BarButton";
import { Menu, toOptions, type MenuOption, type MenuProps } from "./Menu";
import { Popover } from "./Popover";

/** One-line filter strip. Everything lives on a single row and wraps if it must. */
export function FilterBar({
  children,
  onReset,
  end,
  fold = false,
  active = 0,
}: {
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
  children,
}: {
  on: boolean;
  onChange: (v: boolean) => void;
  /** what turning it on or off does */
  title?: string;
  children: ReactNode;
}) {
  return (
    <BarButton on={on} pressed={on} title={title} onClick={() => onChange(!on)}>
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

/** Tags behind a popover, so the bar stays one line. The any/every switch sits with them. */
export function TagPicker({
  options,
  selected,
  onToggle,
  onClear,
  mode,
  onMode,
}: {
  options: readonly string[];
  selected: string[];
  onToggle: (t: string) => void;
  onClear: () => void;
  mode: "any" | "every";
  onMode: (m: "any" | "every") => void;
}) {
  return (
    <Popover
      width={440}
      trigger={({ open, toggle }) => (
        <BarButton on={selected.length > 0} expanded={open} onClick={toggle}>
          tags{selected.length > 0 ? ` · ${selected.length}` : ""} ▾
        </BarButton>
      )}
    >
      {() => (
        <>
          <div className="pop__tags">
            {options.map((t) => (
              <button
                key={t}
                type="button"
                className="chip chip--sm mono"
                data-on={selected.includes(t)}
                onClick={() => onToggle(t)}
              >
                {t}
              </button>
            ))}
          </div>
          <div className="pop__foot">
            <span className="mono dim">match</span>
            <Segmented options={["any", "every"] as const} value={mode} onChange={onMode} />
            <BarButton onClick={onClear}>clear</BarButton>
          </div>
        </>
      )}
    </Popover>
  );
}

/** `every` requires all selected tags, `any` requires at least one. */
type Mode = "any" | "every";

function matchTags(itemTags: string[], selected: string[], mode: Mode) {
  if (selected.length === 0) return true;
  return mode === "every"
    ? selected.every((t) => itemTags.includes(t))
    : selected.some((t) => itemTags.includes(t));
}

/** Small hook so every list handles tag selection the same way. */
export function useTagFilter(key?: string) {
  const [localTags, setLocalTags] = useState<string[]>([]);
  const [localMode, setLocalMode] = useState<Mode>("any");
  const { get, all, set, setAll } = useUrlState();

  // a list whose filters are in the address can be reloaded and sent to someone
  const url = key !== undefined;
  const tags = url ? all(key) : localTags;
  const mode: Mode = (url ? get(`${key}-match`) : localMode) === "every" ? "every" : "any";

  const write = (next: string[]) => (url ? setAll(key, next) : setLocalTags(next));

  return {
    tags,
    mode,
    setMode: (m: Mode) =>
      url ? set({ [`${key}-match`]: m === "every" ? m : null }) : setLocalMode(m),
    toggle: (t: string) =>
      write(tags.includes(t) ? tags.filter((x) => x !== t) : [...tags, t]),
    clear: () => write([]),
    reset: () => {
      write([]);
      if (url) set({ [`${key}-match`]: null });
      else setLocalMode("any");
    },
    match: (itemTags: string[]) => matchTags(itemTags, tags, mode),
  };
}
