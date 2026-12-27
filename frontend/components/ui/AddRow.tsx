import type { ReactNode } from "react";
import { useReadOnly } from "./ReadOnly";
import { spot } from "./Spot";
import { tip, type Why } from "./Tip";

/**
 * The way a list grows: the next row, standing where a row stands, its `+` in
 * the numerals' column. Kept at the list's foot even when the list is empty,
 * since an empty list needs the way to fill it most.
 */
export function AddRow({
  onClick,
  children,
  disabled,
  at,
}: {
  onClick: () => void;
  children: ReactNode;
  disabled?: Why;
  /** the place a tip knows it by */
  at?: string;
}) {
  const why = useReadOnly() || disabled;
  return (
    <button type="button" className="addrow mono" onClick={onClick} disabled={Boolean(why)} {...tip(why)} {...spot(at)}>
      {children}
    </button>
  );
}
