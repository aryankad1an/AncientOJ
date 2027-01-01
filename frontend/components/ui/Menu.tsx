"use client";

import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent, type MouseEvent } from "react";
import { BarButton } from "./BarButton";
import { Popover } from "./Popover";
import type { Why } from "./Tip";
import { cx } from "@/lib/cx";
import { takeFocus } from "@/lib/focus";

export type MenuOption = {
  value: string;
  label: string;
  /** optional right-hand note, e.g. how many entries an author has */
  meta?: string;
  /** a second line, for a choice whose name does not explain it */
  desc?: string;
  /** why it cannot be chosen now, said in place of `desc` */
  refused?: Why;
  /** other words the filter finds it by */
  also?: string;
};

/** Options given as bare strings are their own label. */
export const toOptions = (
  options: readonly string[],
  labels?: Record<string, string>,
): MenuOption[] => options.map((v) => ({ value: v, label: labels?.[v] ?? v }));

/** The mark on a button that opens a menu, turned over while it is open. */
export const MenuCaret = ({ open, className }: { open: boolean; className?: string }) => (
  <span className={cx("menu__caret", className)} data-open={open || undefined} aria-hidden>▾</span>
);

export type MenuProps = {
  value: string;
  options: readonly MenuOption[];
  onChange: (v: string) => void;
  noneLabel?: string;
  /** false when the field must always hold something, e.g. a language */
  allowNone?: boolean;
  /** show the filter field; defaults to on once the list is long enough to need it */
  searchable?: boolean;
  searchLabel?: string;
  searchOptions?: (q: string) => Promise<MenuOption[]>;
  width?: number;
  /** why the choice cannot be changed */
  disabled?: Why;
};

/** The one dropdown. A native `select` cannot hold a search field or match the bar. */
export function Menu({
  value,
  options,
  onChange,
  noneLabel = "any",
  allowNone = true,
  searchable,
  searchLabel,
  searchOptions,
  width = 240,
  disabled,
}: MenuProps) {
  const all: MenuOption[] = useMemo(
    () => (allowNone ? [{ value: "", label: noneLabel }, ...options] : [...options]),
    [allowNone, noneLabel, options],
  );
  const current = all.find((o) => o.value === value);

  return (
    <Popover
      width={width}
      trigger={({ open, toggle }) => (
        <BarButton on={value !== ""} expanded={open} disabled={disabled} onClick={toggle}>
          {/* the mark is its own element so a menu used as a form field can
              hold it at the right edge rather than trailing the label */}
          <span className="menu__now">{current?.label ?? noneLabel}</span>
          <MenuCaret open={open} />
        </BarButton>
      )}
    >
      {(close) => (
        <MenuPanel
          value={value}
          options={all}
          searchable={searchable ?? options.length > 7}
          searchLabel={searchLabel}
          searchOptions={searchOptions}
          onChoose={(v) => {
            onChange(v);
            close();
          }}
        />
      )}
    </Popover>
  );
}

/** The list a menu opens, for a `Popover` whose button is not the menu's own. It is there only while open. */
export function MenuPanel({
  value,
  options: all,
  onChoose,
  searchable: withSearch = false,
  searchLabel = "search",
  searchOptions,
}: {
  value: string;
  options: readonly MenuOption[];
  onChoose: (v: string) => void;
  searchable?: boolean;
  searchLabel?: string;
  searchOptions?: (q: string) => Promise<MenuOption[]>;
}) {
  const [q, setQ] = useState("");
  const [remote, setRemote] = useState<{ q: string; options: MenuOption[]; failed?: boolean } | null>(null);
  useEffect(() => {
    if (!searchOptions || !q.trim()) return;
    let left = false;
    const timer = setTimeout(() => {
      searchOptions(q.trim()).then(
        options => { if (!left) setRemote({ q, options }); },
        () => { if (!left) setRemote({ q, options: [], failed: true }); },
      );
    }, 180);
    return () => { left = true; clearTimeout(timer); };
  }, [q, searchOptions]);
  const [active, setActive] = useState(() => Math.max(all.findIndex((o) => o.value === value), 0));
  const listRef = useRef<HTMLDivElement>(null);
  /* a row that scrolls in under a pointer at rest was not pointed at: the highlight stays, and nothing is redrawn */
  const pointer = useRef("");
  const pointAt = (e: MouseEvent, i: number) => {
    const at = `${e.clientX},${e.clientY}`;
    if (at === pointer.current) return;
    pointer.current = at;
    setActive(i);
  };
  const listId = useId();

  const shown = useMemo(() => {
    if (searchOptions && q.trim()) return remote?.q === q ? remote.options : [];
    // each word on its own, in whatever order they come to mind
    const words = q.toLowerCase().split(/\s+/);
    return all.filter((o) => {
      const said = `${o.label} ${o.also ?? ""}`.toLowerCase();
      return words.every((w) => said.includes(w));
    });
  }, [all, q, remote, searchOptions]);

  const reveal = (i: number) => {
    listRef.current?.querySelectorAll<HTMLElement>(".menu__opt")[i]?.scrollIntoView({
      block: "nearest",
    });
    return i;
  };

  const choose = (o: MenuOption) => {
    if (!o.refused) onChoose(o.value);
  };

  /** Arrows move the highlight, enter takes it — no option ever holds focus. */
  const onKeyDown = (e: KeyboardEvent) => {
    const last = shown.length - 1;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      setActive((i) => {
        const next = e.key === "ArrowDown" ? i + 1 : i - 1;
        return reveal((next + shown.length) % Math.max(shown.length, 1));
      });
    } else if (e.key === "Home") {
      e.preventDefault();
      setActive(reveal(0));
    } else if (e.key === "End" && last >= 0) {
      e.preventDefault();
      setActive(reveal(last));
    } else if ((e.key === "Enter" || e.key === " ") && shown[active]) {
      // space only picks where it is not being typed into the filter
      if (e.key === " " && withSearch) return;
      e.preventDefault();
      choose(shown[active]);
    }
  };

  return (
    <div
      className="menu"
      /* the panel is the keyboard's home while it is open, whether or not
         it holds a field: the handler is here so both paths share it, and the
         panel takes the focus where there is no field to take it */
      tabIndex={-1}
      ref={withSearch ? undefined : takeFocus}
      /* whichever of the two holds focus owns the pointer into the list,
         so the highlighted option is announced and not merely painted */
      aria-controls={withSearch ? undefined : listId}
      aria-activedescendant={
        withSearch || !shown[active] ? undefined : `${listId}-${active}`
      }
      onKeyDown={onKeyDown}
    >
      {withSearch && (
        <input
          className="menu__search mono"
          // the panel only exists while open, so this focuses on every open
          autoFocus
          value={q}
          placeholder={searchLabel}
          aria-label={searchLabel}
          aria-controls={listId}
          aria-activedescendant={shown[active] ? `${listId}-${active}` : undefined}
          onChange={(e) => {
            setQ(e.target.value);
            setActive(0);
          }}
        />
      )}

      {searchOptions && q.trim() && (remote?.q !== q ? <span role="status">Searching…</span> : remote.failed ? <span role="alert">Search failed. Change the query to retry.</span> : null)}
      <div className="menu__list" id={listId} ref={listRef} role="listbox">
        {shown.map((o, i) => (
          <button
            key={o.value}
            id={`${listId}-${i}`}
            type="button"
            role="option"
            tabIndex={-1}
            aria-selected={o.value === value}
            aria-disabled={!!o.refused || undefined}
            className="menu__opt mono"
            data-on={o.value === value}
            data-active={i === active}
            data-told={!!(o.refused || o.desc) || undefined}
            onMouseMove={(e) => pointAt(e, i)}
            onClick={() => choose(o)}
          >
            <span className="menu__label">
              {o.label}
              {(o.refused || o.desc) && <span className="menu__desc plain">{o.refused || o.desc}</span>}
            </span>
            {o.meta && <span className="menu__meta dim">{o.meta}</span>}
          </button>
        ))}

        {shown.length === 0 && <p className="menu__empty mono dim">no match</p>}
      </div>
    </div>
  );
}
