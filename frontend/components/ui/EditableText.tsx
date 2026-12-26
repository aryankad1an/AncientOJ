"use client";

import { useEffect, useRef, useState } from "react";
import { useReadOnly } from "./ReadOnly";
import { tip } from "./Tip";

/**
 * A name that is changed where it stands. Hovering it says so; a click turns
 * it into a field of the same type and size. Enter or leaving it keeps the new
 * name, Escape keeps the old one, and a blank one is never kept.
 */
export function EditableText({
  value,
  onChange,
  label,
  maxLength,
}: {
  value: string;
  onChange: (v: string) => void;
  /** what the field is, for a screen reader */
  label: string;
  maxLength?: number;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const field = useRef<HTMLInputElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  /** the keyboard finished it, so the keyboard goes back to the name */
  const back = useRef(false);
  const editing = draft !== null;
  const locked = useReadOnly();

  useEffect(() => {
    if (editing) field.current?.select();
    else if (back.current) button.current?.focus({ preventScroll: true });
    back.current = false;
  }, [editing]);

  const finish = (next: string | null) => {
    // taking the field away blurs it, which asks a second time
    if (draft === null) return;
    setDraft(null);
    const name = next?.trim();
    if (name && name !== value) onChange(name);
  };

  if (locked) return <span className="edt"><span className="edt__name" {...tip(locked)}>{value}</span></span>;
  if (editing)
    return (
      <input
        ref={field}
        className="edt__in"
        aria-label={label}
        autoFocus
        autoCorrect="off"
        size={Math.max(draft.length, 6)}
        maxLength={maxLength}
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={() => finish(draft)}
        onKeyDown={(e) => {
          if (e.nativeEvent.isComposing || (e.key !== "Enter" && e.key !== "Escape")) return;
          e.preventDefault();
          back.current = true;
          finish(e.key === "Enter" ? draft : null);
        }}
      />
    );

  return (
    <span className="edt">
      <button
        ref={button}
        type="button"
        className="edt__name"
        onClick={() => setDraft(value)}
        {...tip("click to rename")}
      >
        {value}
      </button>
    </span>
  );
}
