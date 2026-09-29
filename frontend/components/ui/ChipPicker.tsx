"use client";

import { BarButton } from "./BarButton";
import { ChipGrid } from "./ChipGrid";
import { Popover } from "./Popover";

/**
 * Choosing several things out of a short list: the chip grid, behind a
 * trigger that says how many are chosen.
 */
export function ChipPicker({
  options,
  selected,
  onToggle,
  onClear,
  label,
  empty,
}: {
  options: readonly string[];
  selected: readonly string[];
  onToggle: (value: string) => void;
  onClear: () => void;
  /** what the trigger says when nothing is chosen */
  label: string;
  /** what the panel says when there is nothing to choose from */
  empty: string;
}) {
  return (
    <Popover
      width={380}
      trigger={({ open, toggle }) => (
        <BarButton on={selected.length > 0} expanded={open} onClick={toggle}>
          <span className="menu__now" data-verbatim>
            {selected.length === 0
              ? label
              : selected.length <= 2
                ? selected.join(", ")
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
            <ChipGrid options={options} selected={selected} onToggle={onToggle} />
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
