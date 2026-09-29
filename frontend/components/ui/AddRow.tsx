import type { ReactNode } from "react";

/**
 * The way a list grows: the next row, standing where a row stands, its `+` in
 * the numerals' column. Kept at the list's foot even when the list is empty,
 * since an empty list needs the way to fill it most.
 */
export function AddRow({
  onClick,
  children,
  disabled,
  title,
}: {
  onClick: () => void;
  children: ReactNode;
  disabled?: boolean;
  /** why it is disabled, when it is */
  title?: string;
}) {
  return (
    <button type="button" className="addrow mono" onClick={onClick} disabled={disabled} title={title}>
      {children}
    </button>
  );
}
