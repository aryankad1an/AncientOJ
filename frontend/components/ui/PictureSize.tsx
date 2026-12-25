"use client";

import { useState } from "react";
import { ToggleChip } from "./FilterBar";
import { TextField } from "./Form";
import { TextButton } from "./TextButton";
import { sized, type Size } from "@/lib/markdown";

/** One side, in pixels. Half typed, or emptied to type another, it is the field's own; it is the picture's once it is a number. */
function Side({ label, value, own, onChange }: {
  label: string;
  value: number | undefined;
  /** what it is when nobody has said */
  own: number | undefined;
  onChange: (n: number | undefined) => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <label
      onBlur={() => {
        if (draft !== null && !Number(draft) && value) onChange(undefined);
        setDraft(null);
      }}
    >
      <span className="mono dim">{label}</span>
      <TextField
        variant="mono"
        inputMode="numeric"
        value={draft ?? String(value ?? "")}
        placeholder={String(own ?? "auto")}
        onChange={(v) => {
          const typed = v.replace(/\D/g, "").slice(0, 4);
          setDraft(typed);
          if (Number(typed)) onChange(Number(typed));
        }}
      />
    </label>
  );
}

/**
 * How large a picture is drawn. While it keeps its shape only one side is said
 * and the other follows; with both said it is stretched to them.
 */
export function PictureSize({ value, own, onChange }: {
  value: Size;
  /** the file's own size, where it is known */
  own: Size | null;
  onChange: (next: Size) => void;
}) {
  const free = Boolean(value.w && value.h);
  const now = sized(value, own);
  const whole = { w: now.w ?? own?.w, h: now.h ?? own?.h };

  return (
    <div
      className="psize"
      role="group"
      aria-label="Picture size"
      // Safari gives a pressed button no focus, and the editor would take that for leaving it
      onMouseDown={(e) => {
        if ((e.target as Element).closest("button")) e.preventDefault();
      }}
    >
      <Side label="Width" value={now.w} own={own?.w} onChange={(w) => onChange({ w, h: free ? value.h : undefined })} />
      <Side label="Height" value={now.h} own={own?.h} onChange={(h) => onChange({ w: free ? value.w : undefined, h })} />
      <span className="mono dim">px</span>
      <ToggleChip
        on={!free}
        disabled={!free && !(whole.w && whole.h) && "the picture’s own size is not known, so its shape cannot be changed"}
        onChange={(keep) => onChange(keep ? { w: value.w } : whole)}
        title="one side follows the other, so the picture is not stretched"
      >
        keep shape
      </ToggleChip>
      {(value.w || value.h) && <TextButton onClick={() => onChange({})}>original size</TextButton>}
    </div>
  );
}
