"use client";

import { BarButton } from "./BarButton";
import { Popover } from "./Popover";

/**
 * Choosing several things out of a short list. The same chip grid the tag
 * filter uses, behind a trigger that says how many are chosen.
 */
export function ChipPicker({
  options,
  selected,
  labels,
  onToggle,
  onClear,
  label,
  empty,
  width = 380,
}: {
  options: readonly string[];
  selected: readonly string[];
  /** display name per option; the option's own value where absent */
  labels?: Record<string, string>;
  onToggle: (value: string) => void;
  onClear: () => void;
  /** what the trigger says when nothing is chosen */
  label: string;
  /** what the panel says when there is nothing to choose from */
  empty: string;
  width?: number;
}) {
  const name = (v: string) => labels?.[v] ?? v;

  return (
    <Popover
      width={width}
      trigger={({ open, toggle }) => (
        <BarButton on={selected.length > 0} expanded={open} onClick={toggle}>
          <span className="menu__now" data-verbatim>
            {selected.length === 0
              ? label
              : selected.length <= 2
                ? selected.map(name).join(", ")
                : `${selected.length} chosen`}
          </span>
          <span className="menu__caret" data-open={open || undefined} aria-hidden>
            ▾
          </span>
        </BarButton>
      )}
    >
      {() =>
        options.length === 0 ? (
          <p className="menu__empty mono dim">{empty}</p>
        ) : (
          <>
            <div className="pop__tags">
              {options.map((o) => (
                <button
                  key={o}
                  type="button"
                  className="chip chip--sm mono"
                  data-on={selected.includes(o)}
                  aria-pressed={selected.includes(o)}
                  onClick={() => onToggle(o)}
                >
                  {name(o)}
                </button>
              ))}
            </div>
            <div className="pop__foot">
              <span className="mono dim">
                {selected.length === 0 ? "none chosen" : `${selected.length} chosen`}
              </span>
              <BarButton onClick={onClear} disabled={selected.length === 0}>
                clear
              </BarButton>
            </div>
          </>
        )
      }
    </Popover>
  );
}
