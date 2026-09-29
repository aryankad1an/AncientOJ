"use client";

import { useEffect, useRef, type ReactNode } from "react";

/** The one modal. Escape and the scrim close it; focus enters on open, returns on close, and Tab is kept inside. */
export function Dialog({
  title,
  note,
  onClose,
  children,
  foot,
  size = "md",
}: {
  title: string;
  /** one line under the title: what this dialog is for */
  note?: string;
  onClose: () => void;
  children: ReactNode;
  /** the actions, right aligned; the primary one last */
  foot: ReactNode;
  /** `lg` for a panel holding a table; `full` for one that takes the window */
  size?: "md" | "lg" | "full";
}) {
  const panel = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    /* read `tabIndex` rather than match the attribute: a trap must skip controls taken out of the tab order */
    const focusable = () =>
      Array.from(
        panel.current?.querySelectorAll<HTMLElement>(
          "a[href], button:not([disabled]), input, textarea, select, [tabindex]",
        ) ?? [],
      ).filter((el) => el.tabIndex >= 0);

    focusable()[0]?.focus();

    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        onClose();
        return;
      }
      if (e.key !== "Tab") return;
      const items = focusable();
      if (items.length === 0) return;
      const first = items[0];
      const last = items[items.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };

    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      opener?.focus?.();
    };
  }, [onClose]);

  return (
    <>
      <div className="dlg__scrim" aria-hidden onClick={onClose} />
      <div className="dlg" data-size={size} role="dialog" aria-modal aria-label={title} ref={panel}>
        <div className="dlg__head">
          <span className="mono">{title}</span>
          {note && <span className="mono dim plain dlg__note">{note}</span>}
        </div>
        <div className="dlg__body">{children}</div>
        <div className="dlg__foot">{foot}</div>
      </div>
    </>
  );
}
