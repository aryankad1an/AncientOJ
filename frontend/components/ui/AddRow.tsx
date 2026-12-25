import type { ReactNode } from "react";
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
}: {
  onClick: () => void;
  children: ReactNode;
  disabled?: Why;
}) {
  return (
    <button type="button" className="addrow mono" onClick={onClick} disabled={Boolean(disabled)} {...tip(disabled)}>
      {children}
    </button>
  );
}
