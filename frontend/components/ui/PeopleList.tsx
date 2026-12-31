import type { ComponentProps } from "react";
import type { Who } from "@/lib/api";
import { fullName } from "@/lib/content";
import { cx } from "@/lib/cx";

/** The members a half-typed handle could be, one of them picked out. */
export function PeopleList({ people, at, onChoose, className, ...list }: {
  people: readonly Who[];
  /** the one picked out, counted from 0 */
  at: number;
  onChoose: (who: Who) => void;
} & ComponentProps<"ul">) {
  return (
    <ul {...list} className={cx("ed__ac", className)} role="listbox">
      {people.map((w, i) => (
        <li key={w.handle} role="option" aria-selected={i === at} data-on={i === at}>
          <button
            type="button"
            tabIndex={-1}
            // what is being typed in keeps the focus, and its caret stays where the handle is
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => onChoose(w)}
          >
            <span className="ed__ac-l">@{w.handle}</span>
            <span className="ed__ac-d dim">{fullName(w)}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}
